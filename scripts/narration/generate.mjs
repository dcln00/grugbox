import { execFileSync, spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { basename, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { readArticle } from './article.mjs'

const root = fileURLToPath(new URL('../../', import.meta.url))
const synthesizer = fileURLToPath(new URL('./synthesize.py', import.meta.url))
const voice = 'am_puck'
const slugPattern = /^[a-z0-9][a-z0-9-]*$/
const articlePathPattern = /^content\/articles\/([a-z0-9][a-z0-9-]*)\.md$/

function git(args, options = {}) {
  return execFileSync('git', args, { cwd: root, encoding: 'utf8', ...options })
}

function gitObject(ref) {
  return git(['cat-file', '--batch-check=%(objectname)'], { input: `${ref}\n` })
    .trim().match(/^[a-f0-9]{40,64}$/)?.[0]
}

function audioPaths(slug, text) {
  const revision = createHash('sha256').update(`v1\0${voice}\0${text}`).digest('hex').slice(0, 16)
  const src = `/audio/articles/${slug}-${revision}.mp3`
  return { src, asset: `public${src}` }
}

function durationOf(path) {
  return Number(execFileSync('ffprobe', [
    '-v', 'error', '-select_streams', 'a:0', '-show_entries', 'stream=duration',
    '-of', 'default=noprint_wrappers=1:nokey=1', path,
  ], { encoding: 'utf8' }).trim())
}

function generateAudio(text, asset) {
  const output = join(root, asset)
  if (existsSync(output)) {
    const duration = durationOf(output)
    if (Number.isFinite(duration) && duration > 0) return Math.ceil(duration)
    throw new Error(`Invalid recording at ${asset}. Remove it and rerun generation.`)
  }

  const python = process.env.NARRATION_PYTHON ||
    git(['config', '--default', '', '--get', 'narration.python']).trim()
  if (!python || !existsSync(python)) {
    throw new Error('Set narration.python to PDF Narrator’s venv/bin/python and mount its drive.')
  }
  for (const tool of ['ffmpeg', 'ffprobe']) {
    if (spawnSync(tool, ['-version'], { stdio: 'ignore' }).status !== 0) {
      throw new Error(`Install ${tool} and make it available on PATH before generating narration.`)
    }
  }

  const cache = join(root, '.cache')
  mkdirSync(cache, { recursive: true })
  const temporary = mkdtempSync(join(cache, 'narration-'))
  try {
    const speech = join(temporary, 'article.txt')
    const wav = join(temporary, 'article.wav')
    const mp3 = join(temporary, 'article.mp3')
    writeFileSync(speech, text)
    console.log(`Generating ${asset} with Kokoro (${voice})…`)
    execFileSync(python, [synthesizer, speech, voice, wav], { stdio: 'inherit' })
    execFileSync('ffmpeg', [
      '-v', 'error', '-i', wav, '-ac', '1', '-c:a', 'libmp3lame', '-b:a', '48k', mp3,
    ], { stdio: 'inherit' })
    const duration = durationOf(mp3)
    if (!Number.isFinite(duration) || duration <= 0) throw new Error('The MP3 has no playable audio.')
    mkdirSync(join(root, 'public/audio/articles'), { recursive: true })
    renameSync(mp3, output)
    return Math.ceil(duration)
  } finally {
    rmSync(temporary, { recursive: true, force: true })
  }
}

function validDuration(narration) {
  return Number.isSafeInteger(narration?.durationSeconds) && narration.durationSeconds > 0
}

async function generateStaged() {
  const paths = git(['diff', '--cached', '--name-only', '--diff-filter=AM', '--no-renames',
    '-z', '--', 'content/articles/*.md']).split('\0').filter(path => articlePathPattern.test(path))
  const updates = []

  for (const path of paths) {
    const slug = path.match(articlePathPattern)[1]
    const original = git(['show', `:${path}`])
    const staged = await readArticle(original)
    const previousObject = gitObject(`HEAD:${path}`)
    const previous = previousObject ? await readArticle(git(['cat-file', 'blob', previousObject])) : null
    const { src, asset } = audioPaths(slug, staged.text)
    const existing = staged.narration

    if (validDuration(existing) && existing.src === src && gitObject(`:${asset}`)) continue
    if (validDuration(existing) && /^https:\/\//i.test(existing.src) &&
        existing.src !== previous?.narration?.src) continue
    if (previous?.text === staged.text && existing?.src !== src) continue

    // Git commits specified paths from a separate index and restores the actual index afterward.
    if (/^next-index-\d+\.lock$/.test(basename(process.env.GIT_INDEX_FILE || ''))) {
      throw new Error('Stage the article with git add, then run git commit so the hook can include its audio.')
    }

    const narration = { src, durationSeconds: generateAudio(staged.text, asset) }
    updates.push({ path, original, next: staged.withNarration(narration), asset })
  }

  // Stage the source read from the index, never any additional working-tree edits.
  const entries = []
  for (const { path, original, next, asset } of updates) {
    const current = git(['ls-files', '-s', '--', path])
    const [mode, blob] = current.split(' ')
    if ((mode !== '100644' && mode !== '100755') || git(['cat-file', 'blob', blob]) !== original) {
      throw new Error(`${path} changed in the index during generation. Retry the commit.`)
    }
    const article = git(['hash-object', '-w', '--path', path, '--stdin'], { input: next }).trim()
    const audio = git(['hash-object', '-w', '--', asset]).trim()
    entries.push(`${mode} ${article}\t${path}\0`, `100644 ${audio}\t${asset}\0`)
  }
  if (!entries.length) return
  git(['update-index', '-z', '--index-info'], { input: entries.join('') })

  for (const { path, original, next } of updates) {
    const working = join(root, path)
    if (existsSync(working) && readFileSync(working, 'utf8') === original) {
      writeFileSync(working, next)
    } else {
      console.log(`Staged narration metadata for ${path} alongside your existing working-tree edits.`)
    }
  }
}

async function main([argument, ...extra]) {
  if (argument === '--staged' && !extra.length) return generateStaged()
  if (!argument || !slugPattern.test(argument) || extra.length) {
    throw new Error('Usage: npm run narration:generate -- <article-slug>')
  }

  const path = join(root, 'content/articles', `${argument}.md`)
  const source = readFileSync(path, 'utf8')
  const article = await readArticle(source)
  const { src, asset } = audioPaths(argument, article.text)
  const durationSeconds = generateAudio(article.text, asset)
  if (readFileSync(path, 'utf8') !== source) throw new Error('The article changed during generation. Retry.')
  const updated = article.withNarration({ src, durationSeconds })
  if (updated !== source) writeFileSync(path, updated)
  console.log(`${asset} (${durationSeconds} seconds)`)
}

try {
  await main(process.argv.slice(2))
} catch (error) {
  console.error(`Article narration: ${error.message}`)
  process.exitCode = 1
}
