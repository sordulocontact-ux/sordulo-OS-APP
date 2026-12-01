import { describe, expect, it } from 'vitest'
import type { ClaudeSession, IslandMusic, IslandNotification, IslandSnapshot } from '../types'
import { MEET_BACKGROUND } from '../geometry'
import { backgroundRowLabel, backgroundRows, formatElapsed, islandLabel, sessionsSummary, sessionsTitle } from './labels'
import type { IslandReview } from './types'

const snap = (over: Partial<IslandSnapshot>): IslandSnapshot => ({
  state: 'repos',
  primary: null,
  secondary: null,
  background: [],
  activityCount: 0,
  pinnedId: null,
  notification: null,
  withCall: false,
  ask: null,
  askPosition: null,
  focusMode: false,
  choice: null,
  heldByHover: false,
  ...over,
})

const session = (status: ClaudeSession['status']): ClaudeSession => ({
  id: status,
  projectName: 'PDS OS',
  projectId: null,
  cwd: 'C:/pds',
  branch: null,
  task: null,
  step: null,
  status,
  startedAt: 0,
  conflict: false,
  error: false,
  subagents: 0,
})

describe('formatElapsed', () => {
  it('formats mm:ss', () => {
    expect(formatElapsed(0)).toBe('00:00')
    expect(formatElapsed(65_400)).toBe('01:05')
    expect(formatElapsed(-10)).toBe('00:00')
  })
})

describe('sessionsSummary', () => {
  it('counts like the prototype', () => {
    const list = [session('working'), session('working'), session('waiting'), session('done'), session('idle')]
    expect(sessionsSummary(list)).toBe('2 en cours, 1 à autoriser, 1 en pause, 1 terminée')
    expect(sessionsTitle(5)).toBe('5 sessions Claude Code')
  })
})

describe('islandLabel', () => {
  it('uses the prototype labels', () => {
    expect(islandLabel(snap({}), 0, null)).toBe('Repos')
    expect(islandLabel(snap({ state: 'meet' }), 0, null)).toBe('Appel en cours')
    expect(islandLabel(snap({ state: 'multi' }), 3, null)).toBe('3 sessions Claude Code')
    expect(islandLabel(snap({ state: 'appel' }), 0, 'Discord')).toBe('Appel détecté dans Discord')
    expect(islandLabel(snap({ state: 'appel' }), 0, '')).toBe('Enregistrer un appel')
    expect(islandLabel(snap({ state: 'appel' }), 0, null)).toBe('Appel détecté')
    expect(islandLabel(snap({ state: 'dragOver' }), 0, null)).toBe('Dépôt d’un fichier')
  })

  it('announces the notification content', () => {
    const notification: IslandNotification = {
      id: 'n1',
      kind: 'tickets',
      visual: { type: 'icon', icon: 'tickets' },
      tone: 'neutral',
      title: '6 tickets à valider',
      subtitle: 'Call Ibé, PDS OS',
      button: 'Valider',
      action: { type: 'dismiss' },
      durationMs: 7000,
      interrupt: false,
    }
    expect(islandLabel(snap({ state: 'notif', notification, withCall: true }), 0, null)).toBe(
      'Notification pendant un appel : 6 tickets à valider, Call Ibé, PDS OS',
    )
  })

  it('uses the progress label', () => {
    const primary = {
      id: 'prog:upload',
      order: 1,
      kind: 'progress' as const,
      stage: 'upload' as const,
      label: 'Import de l’audio',
      fraction: null,
      startedAt: 0,
      estimatedMs: 3200,
    }
    expect(islandLabel(snap({ state: 'progress', primary }), 0, null)).toBe('Import de l’audio')
  })

  it('ajoute le détail de la progression (message du commit d’un déploiement)', () => {
    const primary = {
      id: 'prog:deploy:prj-1',
      order: 1,
      kind: 'progress' as const,
      stage: 'deploy' as const,
      label: 'sordulo-OS-APP',
      detail: 'feat(ile): plus d’aperçu',
      meta: 'main',
      fraction: null,
      startedAt: 0,
      estimatedMs: 60_000,
    }
    expect(islandLabel(snap({ state: 'progress', primary }), 0, null)).toBe('sordulo-OS-APP : feat(ile): plus d’aperçu')
  })
})

describe('musique', () => {
  const music: IslandMusic = {
    canControl: true,
    title: 'Nuit blanche',
    artist: 'Lou',
    album: null,
    appName: 'Spotify',
    playing: true,
    positionMs: 0,
    durationMs: 200_000,
    positionAt: 0,
    artworkUrl: null,
    palette: null,
  }

  it('annonce le morceau, en lecture ou en pause', () => {
    const s = snap({ state: 'music' })
    expect(islandLabel(s, 0, null)).toBe('Musique')
    expect(islandLabel(s, 0, null, music)).toBe('Musique : Nuit blanche, Lou')
    expect(islandLabel(s, 0, null, { ...music, playing: false })).toBe('Musique en pause : Nuit blanche, Lou')
    expect(islandLabel(s, 0, null, { ...music, artist: null })).toBe('Musique : Nuit blanche')
  })

  it('ligne « aussi en cours » avec le titre, et « En pause »', () => {
    const act = { id: 'music', kind: 'music', order: 1 } as const
    expect(backgroundRows([act], [], music)[0]).toMatchObject({ title: 'Musique', detail: 'Nuit blanche, Lou', status: '' })
    expect(backgroundRows([act], [], { ...music, playing: false })[0]?.status).toBe('En pause')
    expect(backgroundRows([act], [])[0]?.detail).toBe('')
  })
})

describe('backgroundRows', () => {
  const s = (id: string, status: ClaudeSession['status'], over: Partial<ClaudeSession> = {}): ClaudeSession => ({
    ...session(status),
    id,
    step: `Étape ${id}`,
    ...over,
  })
  const agent = { id: 'agent', kind: 'agent', sessionId: 'b', order: 1 } as const
  const multi = { id: 'multi', kind: 'multi', order: 2 } as const
  const upload = {
    id: 'prog:upload',
    kind: 'progress',
    stage: 'upload',
    label: 'Import de l’audio',
    fraction: 0.42,
    startedAt: 0,
    estimatedMs: 1000,
    order: 3,
  } as const

  it('une ligne par progression et par session, avec le statut', () => {
    const rows = backgroundRows([upload, agent], [s('a', 'working'), s('b', 'waiting')])
    expect(rows.map((r) => [r.title, r.detail, r.status, r.tone])).toEqual([
      ['Import de l’audio', '', '42 %', 'muted'],
      ['PDS OS', 'Étape b', 'Attend ta réponse', 'waiting'],
    ])
  })

  it('multi : toutes les sessions, conflit et blocage signalés', () => {
    const rows = backgroundRows([multi], [s('a', 'working', { conflict: true }), s('b', 'working', { error: true })])
    expect(rows.map((r) => [r.status, r.tone])).toEqual([
      ['Conflit', 'conflict'],
      ['Bloquée', 'error'],
    ])
  })

  it('progression avec un détail : le détail dans la ligne', () => {
    const deploy = { ...upload, id: 'prog:deploy:prj-1', stage: 'deploy', label: 'sordulo-OS-APP', detail: 'Refonte du header', fraction: null } as const
    expect(backgroundRows([deploy], [])[0]).toMatchObject({ title: 'sordulo-OS-APP', detail: 'Refonte du header', status: 'En cours' })
  })

  it('au-delà de 3 lignes, la dernière résume le reste', () => {
    const sessions = ['a', 'b', 'c', 'd'].map((id) => s(id, 'done'))
    const rows = backgroundRows([upload, multi], sessions)
    expect(rows).toHaveLength(MEET_BACKGROUND.maxRows)
    expect(rows[2]?.title).toBe('3 autres activités')
  })

  it('aucune activité : aucune ligne', () => {
    expect(backgroundRows([], [s('a', 'working')])).toEqual([])
  })

  const music = { id: 'music', kind: 'music', order: 4 } as const
  const track: IslandMusic = {
    title: 'Nuit blanche',
    artist: 'Lou',
    album: null,
    appName: 'Spotify',
    playing: true,
    positionMs: null,
    durationMs: null,
    positionAt: 0,
    artworkUrl: null,
    palette: null,
    canControl: true,
  }

  it('chaque ligne dit quoi faire au clic, sans lire son id', () => {
    const rows = backgroundRows([upload, agent, music], [s('a', 'working'), s('b', 'waiting')], track)
    expect(rows.map((r) => r.target)).toEqual([
      { type: 'activity', activityId: 'prog:upload', kind: 'progress' },
      { type: 'session', sessionId: 'b', waiting: true },
      { type: 'activity', activityId: 'music', kind: 'music' },
    ])
    const working = backgroundRows([multi], [s('a', 'working')])[0]
    expect(working?.target).toEqual({ type: 'session', sessionId: 'a', waiting: false })
  })

  it('pendant un appel : la musique ouvre le lecteur, une progression n’est qu’une ligne d’information', () => {
    const rows = backgroundRows([upload, multi, music], [s('a', 'working')], track, { duringCall: true })
    expect(rows.map((r) => r.target)).toEqual([
      null,
      { type: 'session', sessionId: 'a', waiting: false },
      { type: 'player' },
    ])
  })

  it('« N autres activités » déplie la liste ; dépliée, toutes les lignes sont là', () => {
    const sessions = ['a', 'b', 'c', 'd', 'e'].map((id) => s(id, 'working'))
    const folded = backgroundRows([upload, multi, music], sessions, track)
    expect(folded).toHaveLength(MEET_BACKGROUND.maxRows)
    expect(folded[2]).toMatchObject({ id: 'more', title: '5 autres activités', target: { type: 'more', hidden: 5 } })
    const expanded = backgroundRows([upload, multi, music], sessions, track, { expanded: true })
    expect(expanded).toHaveLength(7)
    expect(expanded.some((r) => r.target?.type === 'more')).toBe(false)
    expect(expanded.slice(0, 2)).toEqual(folded.slice(0, 2))
  })

  it('nom accessible : l’action, puis le statut', () => {
    const [prog, waiting, tune] = backgroundRows([upload, agent, music], [s('a', 'working'), s('b', 'waiting')], {
      ...track,
      playing: false,
    })
    expect(prog && backgroundRowLabel(prog)).toBe('Afficher Import de l’audio dans l’île (42 %)')
    expect(waiting && backgroundRowLabel(waiting)).toBe('Répondre à la session PDS OS (Attend ta réponse)')
    expect(tune && backgroundRowLabel(tune)).toBe('Afficher la musique dans l’île (Nuit blanche, Lou, En pause)')
    const open = backgroundRows([multi], [s('a', 'working')])[0]
    expect(open && backgroundRowLabel(open)).toBe('Ouvrir PDS OS dans son éditeur (En cours)')
    const player = backgroundRows([music], [], track, { duringCall: true })[0]
    expect(player && backgroundRowLabel(player)).toBe('Ouvrir le lecteur de musique (Nuit blanche, Lou)')
    const more = backgroundRows([upload, multi], ['a', 'b', 'c', 'd'].map((id) => s(id, 'done')))[2]
    expect(more && backgroundRowLabel(more)).toBe('Afficher les 3 autres activités')
    const info = backgroundRows([upload], [], null, { duringCall: true })[0]
    expect(info && backgroundRowLabel(info)).toBeNull()
  })
})

describe('islandLabel (validation des tickets)', () => {
  const review = (over: Partial<IslandReview> = {}): IslandReview => ({
    inputTitle: 'Call Ibé',
    projectName: 'App Ibé',
    tickets: [1, 2, 3, 4, 5].map((n) => ({
      id: `t${n}`,
      type: 'bug' as const,
      title: `Ticket ${n}`,
      description: '',
      quote: null,
      assignee: null,
      fromMarker: n === 2,
    })),
    index: 0,
    loading: false,
    busy: false,
    error: null,
    undo: null,
    ...over,
  })
  const state = snap({ state: 'review' })

  it('annonce le ticket affiché : « Ticket 2 sur 5 : titre », étoile comprise', () => {
    expect(islandLabel(state, 0, null, null, review())).toBe('Ticket 1 sur 5 : Ticket 1')
    expect(islandLabel(state, 0, null, null, review({ index: 1 }))).toBe('Ticket 2 sur 5 : Ticket 2, moment marqué')
  })

  it('annonce le chargement, l’erreur et la fin', () => {
    expect(islandLabel(state, 0, null, null, review({ tickets: [], loading: true }))).toBe('Tickets à valider : chargement')
    expect(islandLabel(state, 0, null, null, review({ tickets: [], error: 'Entrée introuvable' }))).toBe(
      'Tickets à valider : Entrée introuvable',
    )
    expect(islandLabel(state, 0, null, null, review({ tickets: [] }))).toBe('Tous les tickets sont traités')
    expect(islandLabel(state, 0, null)).toBe('Tickets à valider')
  })
})
