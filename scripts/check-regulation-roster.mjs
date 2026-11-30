#!/usr/bin/env node
/**
 * レギュレーション切替日用: 参加ポケモン名簿とリポジトリ収録データの突き合わせツール。
 *
 * 使い方:
 *   node scripts/check-regulation-roster.mjs roster.txt
 *   node scripts/check-regulation-roster.mjs roster.txt --showdown /path/to/showdown-data
 *
 * roster.txt: 1 行 1 項目のテキスト。
 *   - 空行と `#` で始まる行は無視
 *   - ポケモン名は pokemon.json の日本語名、または英語名（Showdown 表記）
 *   - `mega:メガヒードラン` … メガ形態（pokemon-mega.json の日本語名 / 英語名 / key）
 *   - `item:ながねぎ`       … 持ち物（items.json）
 *   - `move:マグマストーム` … 技（moves.json）
 *
 * --showdown <dir>: pokedex.ts / moves.ts / learnsets.ts を含むディレクトリ。
 *   指定すると、未収録ポケモンの Showdown レコード（翻訳用スタブ）、収録済みポケモンの
 *   種族値・タイプ・体重の差分、名簿ポケモンが覚える（第 8/9 世代・進化前含む）
 *   のに moves.json に無いダメージ技の一覧も出力する。省略時はリポジトリのみ検査。
 *
 * 終了コード: 未収録が 1 件でもあれば 1、なければ 0。
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const JSON_DIR = path.join(ROOT, 'src', 'data', 'json')

const TYPE_JA_TO_EN = {
  ノーマル: 'Normal', ほのお: 'Fire', みず: 'Water', でんき: 'Electric', くさ: 'Grass',
  こおり: 'Ice', かくとう: 'Fighting', どく: 'Poison', じめん: 'Ground', ひこう: 'Flying',
  エスパー: 'Psychic', むし: 'Bug', いわ: 'Rock', ゴースト: 'Ghost', ドラゴン: 'Dragon',
  あく: 'Dark', はがね: 'Steel', フェアリー: 'Fairy',
}
const STAT_KEYS = ['hp', 'atk', 'def', 'spa', 'spd', 'spe']

/** 英数字のみ小文字化（Showdown の id 規則） */
export const toId = s => String(s).toLowerCase().replace(/[^a-z0-9]/g, '')

// ---------------------------------------------------------------- Showdown parsers

/** `\t<key>: {` で始まるトップレベルエントリを走査し、2 タブ階層の単純プロパティを返す */
export function parseShowdownTable(text) {
  const out = new Map()
  let key = null
  let props = null
  for (const line of text.split('\n')) {
    if (key === null) {
      const m = /^\t([A-Za-z0-9_]+): \{$/.exec(line)
      if (m) { key = m[1]; props = {} }
      continue
    }
    if (line === '\t},') { out.set(key, props); key = null; continue }
    const m = /^\t\t([A-Za-z0-9_]+): (.+),$/.exec(line)
    if (m) {
      try { props[m[1]] = new Function(`return (${m[2]})`)() } catch { /* 関数など非リテラルは無視 */ }
    }
  }
  return out
}

/** learnsets.ts: key → { moveId: [source tags] } */
export function parseLearnsets(text) {
  const out = new Map()
  let key = null
  let inLearnset = false
  for (const line of text.split('\n')) {
    if (key === null) {
      const m = /^\t([A-Za-z0-9_]+): \{$/.exec(line)
      if (m) { key = m[1]; out.set(key, {}) }
      continue
    }
    if (line === '\t},') { key = null; inLearnset = false; continue }
    if (line === '\t\tlearnset: {') { inLearnset = true; continue }
    if (inLearnset && line === '\t\t},') { inLearnset = false; continue }
    if (inLearnset) {
      const m = /^\t\t\t([A-Za-z0-9_]+): \[(.*)\],$/.exec(line)
      if (m) out.get(key)[m[1]] = [...m[2].matchAll(/"([^"]+)"/g)].map(x => x[1])
    }
  }
  return out
}

export function loadShowdown(dir) {
  const read = f => fs.readFileSync(path.join(dir, f), 'utf8')
  const pokedex = parseShowdownTable(read('pokedex.ts'))
  const byId = new Map()
  for (const [k, v] of pokedex) byId.set(toId(v.name ?? k), k)
  return {
    pokedex,
    moves: parseShowdownTable(read('moves.ts')),
    learnsets: parseLearnsets(read('learnsets.ts')),
    speciesKeyByName: name => {
      const id = toId(name)
      if (pokedex.has(id)) return id
      return byId.get(id) ?? null
    },
  }
}

// ---------------------------------------------------------------- repo data

export function loadRepo(jsonDir = JSON_DIR) {
  const read = f => JSON.parse(fs.readFileSync(path.join(jsonDir, f), 'utf8'))
  return {
    pokemon: read('pokemon.json'),
    megas: read('pokemon-mega.json'),
    items: read('items.json'),
    moves: read('moves.json'),
    abilities: read('abilities.json'),
  }
}

const findByNames = (list, q, extra = []) => {
  const qi = toId(q)
  return list.find(e => e.name === q || e.nameEn === q || extra.some(k => e[k] === q))
    ?? (qi ? list.find(e => e.nameEn && toId(e.nameEn) === qi) : undefined)
}

/** リポジトリのメガ名 → Showdown の種族キー候補 */
export function megaShowdownKey(mega, repo, sd) {
  const en = mega.nameEn.replace(/^Mega /, '')
  const m = /^(.*) ([XYZ])$/.exec(en)
  const candidates = m
    ? [`${m[1]}-Mega-${m[2]}`, `${m[1]}-${m[2]}-Mega`, `${en}-Mega`]
    : [`${en}-Mega`, `${en.replace(/ /g, '-')}-Mega`]
  for (const c of candidates) {
    const k = sd.speciesKeyByName(c)
    if (k) return k
  }
  // フォールバック: 基底種の全国図鑑番号 + forme が Mega で始まるもの
  const base = repo.pokemon.find(p => p.id === mega.basePokemonId)
  const baseKey = base ? sd.speciesKeyByName(base.nameEn) : null
  const num = baseKey ? sd.pokedex.get(baseKey).num : null
  if (num != null) {
    const found = [...sd.pokedex].filter(([, v]) => v.num === num && /Mega/.test(v.forme ?? ''))
    if (m) {
      const f = found.find(([, v]) => v.forme === `Mega-${m[2]}`)
      if (f) return f[0]
    }
    // 見た目違いで複数あるが種族値が同一（例: シャリタツのすがた違い）なら先頭を採用
    if (found.length > 0 && new Set(found.map(([, v]) => JSON.stringify(v.baseStats))).size === 1) return found[0][0]
  }
  return null
}

// ---------------------------------------------------------------- comparison

export function diffAgainstShowdown(entry, sdRec) {
  const diffs = []
  for (const k of STAT_KEYS) {
    const a = entry.baseStats?.[k]
    const b = sdRec.baseStats?.[k]
    if (a !== b) diffs.push(`種族値 ${k}: repo ${a} / Showdown ${b}`)
  }
  const typesEn = (entry.types ?? []).map(t => TYPE_JA_TO_EN[t] ?? t)
  if (typesEn.join('/') !== (sdRec.types ?? []).join('/')) {
    diffs.push(`タイプ: repo ${typesEn.join('/')} / Showdown ${(sdRec.types ?? []).join('/')}`)
  }
  if (entry.weight !== sdRec.weightkg) {
    diffs.push(`体重: repo ${entry.weight} / Showdown ${sdRec.weightkg}`)
  }
  return diffs
}

const fmtStats = s => STAT_KEYS.map(k => s?.[k]).join('/')
const fmtAbilities = a => Object.entries(a ?? {}).map(([k, v]) => (k === 'H' ? `${v}(夢)` : v)).join(' / ')

function printStub(sdRec) {
  console.log(`    Showdown: ${sdRec.name} / タイプ ${sdRec.types.join('/')} / 種族値 ${fmtStats(sdRec.baseStats)} / 特性 ${fmtAbilities(sdRec.abilities)} / 体重 ${sdRec.weightkg}kg`)
  console.log('    スタブ(要翻訳):')
  console.log(JSON.stringify({
    id: sdRec.num,
    name: '【要翻訳】',
    nameEn: sdRec.name,
    types: sdRec.types,
    baseStats: sdRec.baseStats,
    abilities: Object.values(sdRec.abilities ?? {}),
    weight: sdRec.weightkg,
  }, null, 2).split('\n').map(l => `      ${l}`).join('\n'))
}

// ---------------------------------------------------------------- learnset gap

function speciesChain(sd, key) {
  const keys = []
  let cur = key
  const seen = new Set()
  while (cur && !seen.has(cur)) {
    seen.add(cur)
    keys.push(cur)
    const rec = sd.pokedex.get(cur)
    if (rec?.baseSpecies) keys.push(toId(rec.baseSpecies))
    cur = rec?.prevo ? sd.speciesKeyByName(rec.prevo) : null
  }
  return keys
}

export function learnableMoveIds(sd, key) {
  const ids = new Set()
  for (const k of speciesChain(sd, key)) {
    const ls = sd.learnsets.get(k)
    if (!ls) continue
    for (const [mid, tags] of Object.entries(ls)) {
      if (tags.some(t => t.startsWith('9') || t.startsWith('8'))) ids.add(mid)
    }
  }
  return ids
}

// ---------------------------------------------------------------- main

function main() {
  const args = process.argv.slice(2)
  let rosterPath = null
  let sdDir = null
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--showdown') sdDir = args[++i]
    else if (!rosterPath) rosterPath = args[i]
  }
  if (!rosterPath) {
    console.error('使い方: node scripts/check-regulation-roster.mjs <roster.txt> [--showdown <dir>]')
    process.exit(2)
  }
  const repo = loadRepo()
  const sd = sdDir ? loadShowdown(sdDir) : null
  const lines = fs.readFileSync(rosterPath, 'utf8').split('\n').map(l => l.trim()).filter(l => l && !l.startsWith('#'))

  let missing = 0
  const learnerKeys = new Map() // showdown key → 表示名
  const repoMoveIds = new Set(repo.moves.map(m => toId(m.nameEn ?? '')))

  const handleSd = (label, key) => { if (key) learnerKeys.set(key, label) }

  for (const raw of lines) {
    const mm = /^(mega|item|move):\s*(.+)$/.exec(raw)
    const kind = mm ? mm[1] : 'pokemon'
    const name = mm ? mm[2].trim() : raw

    if (kind === 'item') {
      const it = findByNames(repo.items, name)
      if (it) console.log(`[持ち物] ${name}: 収録済み（${it.nameEn} / ${it.calcTag}）`)
      else { missing++; console.log(`[持ち物] ${name}: 未収録`) }
    } else if (kind === 'move') {
      const mv = findByNames(repo.moves, name)
      if (mv) console.log(`[技] ${name}: 収録済み（${mv.type}/${mv.category}/威力${mv.power ?? '-'}/命中${mv.accuracy ?? '-'}/PP${mv.pp}）`)
      else {
        missing++
        console.log(`[技] ${name}: 未収録`)
        const rec = sd && [...sd.moves.values()].find(v => v.name && (toId(v.name) === toId(name)))
        if (rec) console.log(`    Showdown: ${rec.name} / ${rec.type} / ${rec.category} / 威力${rec.basePower} / 命中${rec.accuracy} / PP${rec.pp}`)
      }
    } else if (kind === 'mega') {
      // Showdown 表記（X-Mega / X-Mega-Y）も「Mega X (Y)」に読み替えて探す
      const sdm = /^(.+?)-Mega(?:-([XYZ]))?$/i.exec(name)
      const altId = sdm ? toId(`Mega ${sdm[1].replace(/-/g, ' ')}${sdm[2] ? ` ${sdm[2]}` : ''}`) : null
      const mg = repo.megas.find(m => m.name === name || m.key === name || toId(m.nameEn) === toId(name) || (altId && toId(m.nameEn) === altId))
      if (mg) {
        console.log(`[メガ] ${name}: 収録済み（${mg.key}・${mg.types.join('/')}・${mg.ability}）`)
        if (sd) {
          const k = megaShowdownKey(mg, repo, sd)
          if (!k) console.log('    Showdown に対応するメガが見つかりません')
          else {
            const diffs = diffAgainstShowdown(mg, sd.pokedex.get(k))
            if (diffs.length) diffs.forEach(d => console.log(`    差分: ${d}`))
            else console.log('    Showdown と一致（種族値・タイプ・体重）')
            const base = repo.pokemon.find(p => p.id === mg.basePokemonId)
            handleSd(mg.name, base ? sd.speciesKeyByName(base.nameEn) : null)
          }
        }
      } else {
        missing++
        console.log(`[メガ] ${name}: 未収録`)
        if (sd) {
          const k = sd.speciesKeyByName(name)
          if (k) printStub(sd.pokedex.get(k))
          else console.log('    英語名で指定すると Showdown のスタブを表示できます（例: mega:Heatran-Mega）')
        }
      }
    } else {
      const p = findByNames(repo.pokemon, name)
      if (p) {
        console.log(`[ポケモン] ${name}: 収録済み（id ${p.id}・${p.types.join('/')}・${p.abilities.join('/')}）`)
        if (sd) {
          const k = sd.speciesKeyByName(p.nameEn)
          if (!k) console.log(`    Showdown に ${p.nameEn} が見つかりません`)
          else {
            const diffs = diffAgainstShowdown(p, sd.pokedex.get(k))
            if (diffs.length) diffs.forEach(d => console.log(`    差分: ${d}`))
            else console.log('    Showdown と一致（種族値・タイプ・体重）')
            handleSd(p.name, k)
          }
        }
      } else {
        missing++
        console.log(`[ポケモン] ${name}: 未収録`)
        if (sd) {
          const k = sd.speciesKeyByName(name)
          if (k) { printStub(sd.pokedex.get(k)); handleSd(name, k) }
          else console.log('    日本語名では Showdown を引けません。英語名で指定してください')
        }
      }
    }
  }

  if (sd) {
    console.log('\n=== 技の収録漏れ（名簿ポケモンが第8/9世代で習得・進化前含む・moves.json に無いダメージ技）===')
    const gaps = new Map() // moveId → { rec, learners[] }
    for (const [key, label] of learnerKeys) {
      for (const mid of learnableMoveIds(sd, key)) {
        const rec = sd.moves.get(mid)
        if (!rec || !['Physical', 'Special'].includes(rec.category)) continue
        if (rec.isZ || rec.isMax) continue
        if (repoMoveIds.has(toId(rec.name))) continue
        if (!gaps.has(mid)) gaps.set(mid, { rec, learners: [] })
        gaps.get(mid).learners.push(label)
      }
    }
    if (gaps.size === 0) console.log('なし')
    for (const { rec, learners } of [...gaps.values()].sort((a, b) => a.rec.name.localeCompare(b.rec.name))) {
      const notes = []
      if (rec.ohko) notes.push('一撃必殺')
      if (rec.damage !== undefined) notes.push(`固定ダメージ(${rec.damage})`)
      if (rec.isNonstandard) notes.push(`非標準:${rec.isNonstandard}`)
      console.log(`  ${rec.name} / ${rec.type} / ${rec.category === 'Physical' ? '物理' : '特殊'} / 威力${rec.basePower || '変動'} / 命中${rec.accuracy === true ? '必中' : rec.accuracy} / PP${rec.pp}${notes.length ? ` [${notes.join(', ')}]` : ''}  ← ${learners.join(', ')}`)
    }
  }

  console.log(`\n未収録: ${missing} 件`)
  process.exit(missing > 0 ? 1 : 0)
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main()
