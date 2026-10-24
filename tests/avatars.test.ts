import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import fs from 'node:fs'
import fsp from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { AvatarManager } from '../src/main/avatars'
import { SettingsStore } from '../src/main/store'
import { AVATAR_STATES } from '../src/shared/types'

const here = path.dirname(fileURLToPath(import.meta.url))
const samplePng = path.join(here, '..', 'resources', 'tray.png')

let tempDir: string

beforeEach(async () => {
  tempDir = await fsp.mkdtemp(path.join(os.tmpdir(), 'blinkbuddy-test-'))
})

afterEach(async () => {
  await fsp.rm(tempDir, { recursive: true, force: true })
})

describe('SettingsStore', () => {
  it('creates defaults when no file exists', () => {
    const store = new SettingsStore(tempDir)
    expect(store.settings.workMinutes).toBe(20)
    expect(store.settings.breakSeconds).toBe(20)
    expect(store.settings.avatarId).toBe('cat')
  })

  it('persists and reloads changes, clamping bad values', () => {
    const store = new SettingsStore(tempDir)
    store.update({ workMinutes: 500, breakSeconds: -4, volume: 3, avatarId: 'robot' })
    store.flush()
    const reloaded = new SettingsStore(tempDir)
    expect(reloaded.settings.workMinutes).toBe(180)
    expect(reloaded.settings.breakSeconds).toBe(5)
    expect(reloaded.settings.volume).toBe(1)
    expect(reloaded.settings.avatarId).toBe('robot')
  })

  it('keeps the stats object identity so the timer can mutate it', () => {
    const store = new SettingsStore(tempDir)
    const stats = store.settings.stats
    store.settings.stats.breaksToday = 3
    store.update({ workMinutes: 25 })
    expect(store.settings.stats).toBe(stats)
    expect(store.settings.stats.breaksToday).toBe(3)
    store.flush()
    expect(JSON.parse(fs.readFileSync(store.filePath, 'utf8')).stats.breaksToday).toBe(3)
  })

  it('drops junk messages and keeps valid overrides', () => {
    const store = new SettingsStore(tempDir)
    store.update({
      messagesByAvatar: {
        cat: { alert: ['Hello', 42 as unknown as string], counting: [] },
        dog: { idle: ['Woof'] }
      }
    })
    expect(store.settings.messagesByAvatar.cat.alert).toEqual(['Hello'])
    expect(store.settings.messagesByAvatar.cat.counting).toBeUndefined()
    expect(store.settings.messagesByAvatar.dog.idle).toEqual(['Woof'])
  })
})

describe('AvatarManager', () => {
  it('lists the four built-in avatars', async () => {
    const manager = new AvatarManager(tempDir)
    const packs = await manager.list()
    expect(packs.map((pack) => pack.id)).toEqual(['cat', 'dog', 'blob', 'robot'])
    expect(packs.every((pack) => pack.builtin)).toBe(true)
  })

  it('imports a single image into its own pack with all states', async () => {
    const manager = new AvatarManager(tempDir)
    const result = await manager.importFile(samplePng)
    expect(result.ok).toBe(true)
    expect(result.pack?.builtin).toBe(false)
    for (const state of AVATAR_STATES) {
      expect(result.pack?.states[state]).toMatch(/^blinkbuddy-avatar:\/\/.+\.png$/)
    }

    const packs = await manager.list()
    const custom = packs.find((pack) => pack.id === result.pack?.id)
    expect(custom?.name).toBe('tray')

    const file = await manager.resolveFile(result.pack!.id, 'avatar.png')
    expect(file?.mime).toBe('image/png')
    expect(file?.data.length).toBeGreaterThan(0)
  })

  it('rejects unsupported files and oversized images', async () => {
    const manager = new AvatarManager(tempDir)
    const textFile = path.join(tempDir, 'notes.txt')
    await fsp.writeFile(textFile, 'hello')
    expect((await manager.importFile(textFile)).ok).toBe(false)

    const bigFile = path.join(tempDir, 'big.png')
    await fsp.writeFile(bigFile, Buffer.alloc(5 * 1024 * 1024 + 10))
    const big = await manager.importFile(bigFile)
    expect(big.ok).toBe(false)
    expect(big.error).toMatch(/5 MB/)
  })

  it('imports a valid pack folder and reads its metadata', async () => {
    const manager = new AvatarManager(tempDir)
    const folder = path.join(tempDir, 'My Pack')
    await fsp.mkdir(folder, { recursive: true })
    await fsp.copyFile(samplePng, path.join(folder, 'idle.png'))
    await fsp.writeFile(
      path.join(folder, 'avatar.json'),
      JSON.stringify({
        name: 'Zippy',
        states: { idle: 'idle.png', alert: 'idle.png' },
        fallback: 'idle.png',
        motion: { idle: 'breathe', alert: 'bounce', nope: 'spin' },
        messages: { alert: ['Custom alert!'], idle: ['Custom idle'] }
      })
    )

    const result = await manager.importPackFolder(folder)
    expect(result.ok).toBe(true)
    expect(result.pack?.name).toBe('Zippy')
    expect(result.pack?.motion).toEqual({ idle: 'breathe', alert: 'bounce' })
    expect(result.pack?.messages.alert).toEqual(['Custom alert!'])
    // Groups without custom text fall back to defaults.
    expect(result.pack?.messages.happy.length).toBeGreaterThan(0)
  })

  it('rejects packs whose avatar.json points outside the pack', async () => {
    const manager = new AvatarManager(tempDir)
    const folder = path.join(tempDir, 'evil')
    await fsp.mkdir(folder, { recursive: true })
    await fsp.copyFile(samplePng, path.join(tempDir, 'outside.png'))
    await fsp.writeFile(
      path.join(folder, 'avatar.json'),
      JSON.stringify({ name: 'Evil', states: { idle: '../outside.png' }, fallback: '../outside.png' })
    )
    const result = await manager.importPackFolder(folder)
    expect(result.ok).toBe(false)
    const packs = await manager.list()
    expect(packs.some((pack) => pack.name === 'Evil')).toBe(false)
  })

  it('blocks path traversal in the custom protocol resolver', async () => {
    const manager = new AvatarManager(tempDir)
    const result = await manager.importFile(samplePng)
    expect(result.pack).toBeTruthy()
    expect(await manager.resolveFile(result.pack!.id, '../settings.json')).toBeNull()
    expect(await manager.resolveFile('../etc', 'passwd')).toBeNull()
    expect(await manager.resolveFile(result.pack!.id, 'avatar.exe')).toBeNull()
  })

  it('removes custom avatars but never built-ins', async () => {
    const manager = new AvatarManager(tempDir)
    const result = await manager.importFile(samplePng)
    expect(await manager.remove('cat')).toBe(false)
    expect(await manager.remove(result.pack!.id)).toBe(true)
    expect((await manager.list()).length).toBe(4)
  })
})
