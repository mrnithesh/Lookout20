import fs from 'node:fs/promises'
import path from 'node:path'
import type { AvatarPack, AvatarState, MessageGroup, Motion } from '../shared/types'
import { AVATAR_STATES, MOTIONS } from '../shared/types'
import { builtinAvatars, defaultMessages } from '../shared/defaults'

const MAX_FILE_BYTES = 5 * 1024 * 1024
const MAX_PACK_FILES = 60
const IMAGE_EXTENSIONS = new Set(['.png', '.jpg', '.jpeg', '.webp', '.gif', '.apng', '.svg'])
const MOTION_SET = new Set<string>(MOTIONS)
const GROUPS: MessageGroup[] = ['alert', 'counting', 'happy', 'snooze', 'idle', 'redirect', 'blink']

const MIME: Record<string, string> = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.apng': 'image/apng',
  '.svg': 'image/svg+xml'
}

export interface ImportResult {
  ok: boolean
  error?: string
  pack?: AvatarPack
}

function slugify(input: string): string {
  return (
    input
      .toLowerCase()
      .replace(/\.[^.]+$/, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 32) || 'avatar'
  )
}

function isInside(parent: string, child: string): boolean {
  const relative = path.relative(parent, child)
  return !!relative && !relative.startsWith('..') && !path.isAbsolute(relative)
}

function safeText(value: unknown, max = 180): string | null {
  return typeof value === 'string' && value.trim() ? value.trim().slice(0, max) : null
}

function readMessages(value: unknown): Record<MessageGroup, string[]> {
  const fallback = defaultMessages()
  if (typeof value !== 'object' || value === null) return fallback
  const source = value as Record<string, unknown>
  const result = { ...fallback }
  for (const group of GROUPS) {
    const lines = source[group]
    if (Array.isArray(lines)) {
      const texts = lines
        .filter((line): line is string => typeof line === 'string' && line.trim().length > 0)
        .map((line) => line.slice(0, 240))
        .slice(0, 50)
      if (texts.length) result[group] = texts
    }
  }
  return result
}

async function ensureImage(filePath: string): Promise<string> {
  const ext = path.extname(filePath).toLowerCase()
  if (!IMAGE_EXTENSIONS.has(ext)) {
    throw new Error('Unsupported file type. Use PNG, JPG, WebP, GIF, APNG or SVG.')
  }
  const stat = await fs.stat(filePath)
  if (!stat.isFile()) throw new Error('That path is not a file.')
  if (stat.size > MAX_FILE_BYTES) throw new Error('Image is larger than 5 MB.')
  return ext
}

/**
 * Owns built-in avatars plus user packs in <userData>/avatars.
 * Every referenced file is validated to stay inside its pack directory.
 */
export class AvatarManager {
  readonly dir: string

  constructor(userDataDir: string) {
    this.dir = path.join(userDataDir, 'avatars')
  }

  async ensureDir(): Promise<void> {
    await fs.mkdir(this.dir, { recursive: true })
  }

  async list(): Promise<AvatarPack[]> {
    await this.ensureDir()
    const packs = builtinAvatars()
    let entries: string[] = []
    try {
      entries = await fs.readdir(this.dir)
    } catch {
      return packs
    }
    for (const entry of entries.sort()) {
      const pack = await this.readPack(entry)
      if (pack) packs.push(pack)
    }
    return packs
  }

  private async readPack(id: string): Promise<AvatarPack | null> {
    if (!/^[a-z0-9][a-z0-9-]{0,63}$/.test(id)) return null
    const packDir = path.join(this.dir, id)
    try {
      const raw = JSON.parse(await fs.readFile(path.join(packDir, 'avatar.json'), 'utf8')) as Record<string, unknown>
      return await this.validatePack(id, packDir, raw)
    } catch {
      return null
    }
  }

  private async validatePack(id: string, packDir: string, raw: Record<string, unknown>): Promise<AvatarPack> {
    const name = safeText(raw.name, 40) ?? id
    const fallbackName = safeText(raw.fallback, 255)
    const statesRaw = typeof raw.states === 'object' && raw.states !== null ? (raw.states as Record<string, unknown>) : {}
    const motionRaw = typeof raw.motion === 'object' && raw.motion !== null ? (raw.motion as Record<string, unknown>) : {}

    const states: AvatarPack['states'] = {}
    for (const state of AVATAR_STATES) {
      const file = safeText(statesRaw[state], 255)
      if (!file) continue
      const resolved = path.resolve(packDir, file)
      if (!isInside(packDir, resolved)) continue
      await ensureImage(resolved)
      states[state] = `blinkbuddy-avatar://${id}/${encodeURIComponent(file)}`
    }

    let fallback: string | null = null
    if (fallbackName) {
      const resolved = path.resolve(packDir, fallbackName)
      if (isInside(packDir, resolved)) {
        await ensureImage(resolved)
        fallback = `blinkbuddy-avatar://${id}/${encodeURIComponent(fallbackName)}`
      }
    }

    if (!fallback && AVATAR_STATES.every((state) => !states[state])) {
      throw new Error('Avatar pack has no usable state images.')
    }

    const motion: AvatarPack['motion'] = {}
    for (const state of AVATAR_STATES) {
      const value = motionRaw[state]
      if (typeof value === 'string' && MOTION_SET.has(value)) motion[state] = value as Motion
    }

    return {
      id,
      name,
      builtin: false,
      states,
      fallback,
      motion,
      messages: readMessages(raw.messages)
    }
  }

  async importFile(filePath: string): Promise<ImportResult> {
    try {
      const ext = await ensureImage(filePath)
      await this.ensureDir()
      const base = slugify(path.basename(filePath))
      const id = `${base}-${Date.now().toString(36)}`
      const packDir = path.join(this.dir, id)
      await fs.mkdir(packDir, { recursive: true })
      const fileName = `avatar${ext}`
      await fs.copyFile(filePath, path.join(packDir, fileName))
      const raw = {
        name: path.basename(filePath, path.extname(filePath)).slice(0, 40) || 'My avatar',
        states: Object.fromEntries(AVATAR_STATES.map((state) => [state, fileName])),
        fallback: fileName,
        motion: { idle: 'breathe', alert: 'bounce', counting: 'wiggle', happy: 'dance', sleeping: 'tilt' },
        messages: defaultMessages()
      }
      await fs.writeFile(path.join(packDir, 'avatar.json'), JSON.stringify(raw, null, 2), 'utf8')
      const pack = await this.readPack(id)
      if (!pack) throw new Error('Could not read the imported avatar.')
      return { ok: true, pack }
    } catch (error) {
      return { ok: false, error: error instanceof Error ? error.message : 'Could not import that file.' }
    }
  }

  async importPackFolder(folder: string): Promise<ImportResult> {
    try {
      const raw = JSON.parse(await fs.readFile(path.join(folder, 'avatar.json'), 'utf8')) as Record<string, unknown>
      const files = await fs.readdir(folder, { withFileTypes: true })
      const imageFiles = files.filter(
        (entry) => entry.isFile() && IMAGE_EXTENSIONS.has(path.extname(entry.name).toLowerCase())
      )
      if (imageFiles.length > MAX_PACK_FILES) throw new Error('Avatar pack has too many images (max 60).')
      let total = 0
      for (const entry of imageFiles) {
        const stat = await fs.stat(path.join(folder, entry.name))
        total += stat.size
        if (stat.size > MAX_FILE_BYTES) throw new Error(`${entry.name} is larger than 5 MB.`)
      }
      if (total > 25 * 1024 * 1024) throw new Error('Avatar pack is larger than 25 MB.')

      await this.ensureDir()
      const id = `${slugify(safeText(raw.name, 40) ?? path.basename(folder))}-${Date.now().toString(36)}`
      const target = path.join(this.dir, id)
      await fs.cp(folder, target, {
        recursive: true,
        filter: (source) => {
          const relative = path.relative(folder, source)
          if (!relative) return true
          const depth = relative.split(path.sep).length
          const ext = path.extname(source).toLowerCase()
          return depth <= 2 && (ext === '' || ext === '.json' || IMAGE_EXTENSIONS.has(ext))
        }
      })
      const pack = await this.readPack(id)
      if (!pack) {
        await fs.rm(target, { recursive: true, force: true })
        throw new Error('avatar.json is invalid or points at missing images.')
      }
      return { ok: true, pack }
    } catch (error) {
      return { ok: false, error: error instanceof Error ? error.message : 'Could not import that pack.' }
    }
  }

  async remove(id: string): Promise<boolean> {
    if (builtinAvatars().some((pack) => pack.id === id)) return false
    if (!/^[a-z0-9][a-z0-9-]{0,63}$/.test(id)) return false
    const target = path.join(this.dir, id)
    if (!isInside(this.dir, target)) return false
    try {
      await fs.rm(target, { recursive: true, force: true })
      return true
    } catch {
      return false
    }
  }

  async resolveFile(id: string, fileName: string): Promise<{ data: Buffer; mime: string } | null> {
    if (!/^[a-z0-9][a-z0-9-]{0,63}$/.test(id)) return null
    const packDir = path.join(this.dir, id)
    const resolved = path.resolve(packDir, decodeURIComponent(fileName))
    if (!isInside(packDir, resolved)) return null
    const ext = path.extname(resolved).toLowerCase()
    if (!IMAGE_EXTENSIONS.has(ext)) return null
    try {
      const stat = await fs.stat(resolved)
      if (!stat.isFile() || stat.size > MAX_FILE_BYTES) return null
      return { data: await fs.readFile(resolved), mime: MIME[ext] ?? 'application/octet-stream' }
    } catch {
      return null
    }
  }
}
