/** Outils MCP de lecture : entrées (réunions et retours) et notes. */
import { z } from 'zod'
import { LABELS, type Input, type Member, type Note, type Project, type Ticket, type Transcript } from '../../../../src/shared/types.js'
import { ACCESS, matchesQuery } from '../access.js'
import { McpToolError, SCAN_LIMIT, defineTool, rowOf, rowsOf, type McpToolContext } from './types.js'

type InputListRow = Pick<Input, 'id' | 'project_id' | 'kind' | 'title' | 'status' | 'created_at'>
type InputFullRow = InputListRow &
  Pick<Input, 'raw_text' | 'transcript' | 'speaker_names' | 'markers' | 'error_message' | 'created_by' | 'updated_at'>
type TicketRow = Pick<Ticket, 'id' | 'input_id' | 'title' | 'type' | 'status'>
type NoteRow = Pick<Note, 'id' | 'author_id' | 'project_id' | 'client_id' | 'title' | 'body' | 'visibility' | 'pinned' | 'created_at' | 'updated_at'>

const DEFAULT_MAX_CHARS = 40_000
const MAX_MAX_CHARS = 100_000
const INPUT_LIST_COLUMNS = 'id, project_id, kind, title, status, created_at'

function clock(seconds: number): string {
  const total = Math.max(0, Math.floor(seconds))
  const h = Math.floor(total / 3600)
  const m = Math.floor((total % 3600) / 60)
  const s = total % 60
  const mm = String(m).padStart(2, '0')
  const ss = String(s).padStart(2, '0')
  return h > 0 ? `${h}:${mm}:${ss}` : `${mm}:${ss}`
}

/** Transcription lisible : « [mm:ss] Nom : texte », une ligne par prise de parole. */
export function transcriptText(transcript: Transcript, speakerNames: Record<string, string>): string {
  return transcript.utterances
    .map((u) => `[${clock(u.start)}] ${speakerNames[String(u.speaker)] ?? `Voix ${u.speaker + 1}`} : ${u.text}`)
    .join('\n')
}

/** Le projet doit exister dans l'organisation du jeton (la clé service contourne la RLS). */
async function requireProject(ctx: McpToolContext, projectId: string): Promise<Pick<Project, 'id' | 'name'>> {
  const project = await rowOf<Pick<Project, 'id' | 'name'>>(
    ctx.admin.from('projects').select('id, name').eq('id', projectId).eq('organization_id', ctx.member.organization_id).maybeSingle(),
    'du projet',
  )
  if (!project) throw new McpToolError('Projet introuvable.')
  return project
}

async function ticketsOfInputs(ctx: McpToolContext, projectId: string): Promise<TicketRow[]> {
  return rowsOf<TicketRow>(
    ctx.admin
      .from('tickets')
      .select('id, input_id, title, type, status')
      .eq('organization_id', ctx.member.organization_id)
      .eq('project_id', projectId)
      .order('created_at', { ascending: false })
      .limit(SCAN_LIMIT),
    'des tickets',
  )
}

/* ---------- list_inputs ---------- */

export const listInputsTool = defineTool({
  name: 'list_inputs',
  title: 'Entrées d’un projet',
  description:
    'Les entrées d’un projet (réunions transcrites et retours écrits), les plus récentes d’abord : titre, type, date, statut et nombre de tickets issus. Admin et membre seulement. Lire le contenu avec get_input.',
  schema: z.object({
    project_id: z.uuid().describe('Identifiant du projet (voir list_projects ou search).'),
    limit: z.number().int().min(1).max(100).optional().describe('Nombre d’entrées (20 par défaut).'),
  }),
  roles: ACCESS.inputs,
  readOnly: true,
  async run(ctx, { project_id, limit = 20 }) {
    const project = await requireProject(ctx, project_id)
    const [inputs, tickets] = await Promise.all([
      rowsOf<InputListRow>(
        ctx.admin
          .from('inputs')
          .select(INPUT_LIST_COLUMNS)
          .eq('organization_id', ctx.member.organization_id)
          .eq('project_id', project.id)
          .order('created_at', { ascending: false })
          .limit(limit),
        'des entrées',
      ),
      ticketsOfInputs(ctx, project.id),
    ])
    const counts = new Map<string, number>()
    for (const t of tickets) if (t.input_id) counts.set(t.input_id, (counts.get(t.input_id) ?? 0) + 1)
    const list = inputs.map((i) => ({
      id: i.id,
      title: i.title,
      kind: i.kind,
      status: i.status,
      created_at: i.created_at,
      ticket_count: counts.get(i.id) ?? 0,
    }))
    const text =
      list.length === 0
        ? `Aucune entrée pour ${project.name}.`
        : [
            `${list.length} entrée${list.length > 1 ? 's' : ''} pour ${project.name}, les plus récentes d’abord :`,
            ...list.map(
              (i) =>
                `- ${i.title?.trim() || 'Sans titre'} (${LABELS.inputKind[i.kind]}, ${i.created_at.slice(0, 10)}, ${LABELS.inputStatus[i.status]}, ` +
                `${i.ticket_count} ticket${i.ticket_count > 1 ? 's' : ''}) [id ${i.id}]`,
            ),
          ].join('\n')
    return { text, structured: { project: { id: project.id, name: project.name }, inputs: list } }
  },
})

/* ---------- get_input ---------- */

export const getInputTool = defineTool({
  name: 'get_input',
  title: 'Lire une entrée',
  description:
    'Une entrée complète : métadonnées, transcription (avec les noms des voix) ou texte du retour écrit, moments marqués et tickets qui en sont sortis. Une transcription longue est coupée (40 000 caractères par défaut) : relire la suite avec offset. Admin et membre seulement.',
  schema: z.object({
    input_id: z.uuid().describe('Identifiant de l’entrée (voir list_inputs).'),
    offset: z.number().int().min(0).optional().describe('Position de départ dans la transcription, en caractères (0 par défaut).'),
    max_chars: z
      .number()
      .int()
      .min(1000)
      .max(MAX_MAX_CHARS)
      .optional()
      .describe(`Caractères de transcription renvoyés (${DEFAULT_MAX_CHARS} par défaut, ${MAX_MAX_CHARS} au plus).`),
  }),
  roles: ACCESS.inputs,
  readOnly: true,
  async run(ctx, { input_id, offset = 0, max_chars = DEFAULT_MAX_CHARS }) {
    const input = await rowOf<InputFullRow>(
      ctx.admin
        .from('inputs')
        .select('id, project_id, kind, title, status, created_at, updated_at, raw_text, transcript, speaker_names, markers, error_message, created_by')
        .eq('id', input_id)
        .eq('organization_id', ctx.member.organization_id)
        .maybeSingle(),
      'de l’entrée',
    )
    if (!input) throw new McpToolError('Entrée introuvable.')
    const [project, tickets, author] = await Promise.all([
      requireProject(ctx, input.project_id),
      ticketsOfInputs(ctx, input.project_id),
      input.created_by
        ? rowOf<Pick<Member, 'id' | 'name'>>(
            ctx.admin.from('members').select('id, name').eq('id', input.created_by).eq('organization_id', ctx.member.organization_id).maybeSingle(),
            'du membre',
          )
        : Promise.resolve(null),
    ])
    const own = tickets.filter((t) => t.input_id === input.id).map((t) => ({ id: t.id, title: t.title, type: t.type, status: t.status }))
    const speakers = input.speaker_names ?? {}
    const full = input.transcript ? transcriptText(input.transcript, speakers) : (input.raw_text ?? '')
    const total = full.length
    const start = Math.min(offset, total)
    const slice = full.slice(start, start + max_chars)
    const end = start + slice.length
    const truncated = end < total
    const markers = (Array.isArray(input.markers) ? input.markers : []).map((s) => ({ seconds: s, at: clock(s) }))

    const header =
      `${input.title?.trim() || 'Sans titre'} (${LABELS.inputKind[input.kind]}, ${input.created_at.slice(0, 10)}, ${LABELS.inputStatus[input.status]}), ` +
      `projet ${project.name} [id ${input.id}]`
    const lines = [header]
    if (author) lines.push(`Créée par ${author.name}.`)
    if (input.error_message) lines.push(`Erreur : ${input.error_message}`)
    if (markers.length > 0) lines.push(`Moments marqués : ${markers.map((m) => m.at).join(', ')}.`)
    lines.push(
      own.length === 0
        ? 'Aucun ticket issu de cette entrée.'
        : `Tickets issus de cette entrée :\n${own.map((t) => `- ${t.title} (${t.type}, ${t.status}) [id ${t.id}]`).join('\n')}`,
    )
    if (total === 0) lines.push('Aucune transcription ni texte pour le moment.')
    else {
      lines.push(input.transcript ? 'Transcription :' : 'Texte :', slice)
      if (truncated) {
        lines.push(`[Coupé : caractères ${start} à ${end} sur ${total}. Pour la suite, rappeler get_input avec offset ${end}.]`)
      } else if (start > 0) {
        lines.push(`[Fin : caractères ${start} à ${end} sur ${total}.]`)
      }
    }
    return {
      text: lines.join('\n'),
      structured: {
        input: {
          id: input.id,
          title: input.title,
          kind: input.kind,
          status: input.status,
          created_at: input.created_at,
          updated_at: input.updated_at,
          error_message: input.error_message,
          created_by: author ? { id: author.id, name: author.name } : null,
          project: { id: project.id, name: project.name },
          speaker_names: speakers,
          markers,
        },
        text: slice,
        text_kind: input.transcript ? 'transcript' : 'raw_text',
        total_chars: total,
        offset: start,
        returned_chars: slice.length,
        truncated,
        next_offset: truncated ? end : null,
        tickets: own,
      },
    }
  },
})

/* ---------- notes ---------- */

/**
 * Mêmes règles que la RLS notes_select (0020) : une note perso est lue par son auteur seul, une note d'équipe
 * par l'organisation (rôles admin, membre, finance : ACCESS.notes).
 */
async function visibleNotes(ctx: McpToolContext): Promise<NoteRow[]> {
  const rows = await rowsOf<NoteRow>(
    ctx.admin
      .from('notes')
      .select('id, author_id, project_id, client_id, title, body, visibility, pinned, created_at, updated_at')
      .eq('organization_id', ctx.member.organization_id)
      .order('updated_at', { ascending: false })
      .limit(SCAN_LIMIT),
    'des notes',
  )
  return rows.filter((n) => canReadNote(ctx, n))
}

/** RLS notes_select : perso = son auteur seul ; équipe = l'organisation (déjà filtrée). */
function canReadNote(ctx: McpToolContext, n: Pick<NoteRow, 'visibility' | 'author_id'>): boolean {
  return n.visibility === 'personal' ? n.author_id === ctx.member.id : n.visibility === 'team'
}

const noteTitle = (n: Pick<NoteRow, 'title'>) => n.title.trim() || 'Sans titre'

function noteMeta(n: NoteRow, authors: Map<string, string>) {
  return {
    id: n.id,
    title: n.title,
    visibility: n.visibility,
    pinned: n.pinned,
    project_id: n.project_id,
    client_id: n.client_id,
    author: { id: n.author_id, name: authors.get(n.author_id) ?? null },
    created_at: n.created_at,
    updated_at: n.updated_at,
  }
}

async function authorNames(ctx: McpToolContext): Promise<Map<string, string>> {
  const members = await rowsOf<Pick<Member, 'id' | 'name'>>(
    ctx.admin.from('members').select('id, name').eq('organization_id', ctx.member.organization_id).limit(SCAN_LIMIT),
    'des membres',
  )
  return new Map(members.map((m) => [m.id, m.name]))
}

export const listNotesTool = defineTool({
  name: 'list_notes',
  title: 'Lister les notes',
  description:
    'Les notes visibles par le propriétaire du jeton (ses notes perso et les notes d’équipe), récentes d’abord, avec un début de contenu. Filtrables par projet, client et mots. Lire une note entière avec get_note.',
  schema: z.object({
    project_id: z.uuid().optional().describe('Seulement les notes rattachées à ce projet.'),
    client_id: z.uuid().optional().describe('Seulement les notes rattachées à ce client.'),
    query: z.string().trim().min(2).max(100).optional().describe('Mots à chercher (sans accents ni casse) dans le titre et le contenu.'),
    limit: z.number().int().min(1).max(100).optional().describe('Nombre de notes (20 par défaut).'),
  }),
  roles: ACCESS.notes,
  readOnly: true,
  async run(ctx, { project_id, client_id, query, limit = 20 }) {
    const [notes, authors] = await Promise.all([visibleNotes(ctx), authorNames(ctx)])
    const list = notes
      .filter((n) => (project_id ? n.project_id === project_id : true))
      .filter((n) => (client_id ? n.client_id === client_id : true))
      .filter((n) => (query ? matchesQuery(query, n.title, n.body) : true))
      .sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.updated_at.localeCompare(a.updated_at))
      .slice(0, limit)
      .map((n) => ({ ...noteMeta(n, authors), excerpt: n.body.replace(/\s+/g, ' ').trim().slice(0, 160) }))
    const text =
      list.length === 0
        ? 'Aucune note.'
        : [
            `${list.length} note${list.length > 1 ? 's' : ''} :`,
            ...list.map(
              (n) =>
                `- ${noteTitle(n)} (${LABELS.noteVisibility[n.visibility]}${n.pinned ? ', épinglée' : ''}, ${n.author.name ?? 'auteur inconnu'}, ` +
                `modifiée le ${n.updated_at.slice(0, 10)}) [id ${n.id}]${n.excerpt ? `\n  ${n.excerpt}` : ''}`,
            ),
          ].join('\n')
    return { text, structured: { notes: list } }
  },
})

export const getNoteTool = defineTool({
  name: 'get_note',
  title: 'Lire une note',
  description: 'Une note complète (Markdown). Une note perso d’un autre membre est introuvable.',
  schema: z.object({ note_id: z.uuid().describe('Identifiant de la note (voir list_notes).') }),
  roles: ACCESS.notes,
  readOnly: true,
  async run(ctx, { note_id }) {
    // Lue par son id (pas de plafond SCAN_LIMIT), puis mêmes règles que la liste.
    const row = await rowOf<NoteRow>(
      ctx.admin
        .from('notes')
        .select('id, author_id, project_id, client_id, title, body, visibility, pinned, created_at, updated_at')
        .eq('id', note_id)
        .eq('organization_id', ctx.member.organization_id)
        .maybeSingle(),
      'de la note',
    )
    const note = row && canReadNote(ctx, row) ? row : null
    if (!note) throw new McpToolError('Note introuvable.')
    const authors = await authorNames(ctx)
    const meta = noteMeta(note, authors)
    const text = [
      `${noteTitle(note)} (${LABELS.noteVisibility[note.visibility]}${note.pinned ? ', épinglée' : ''}, ${meta.author.name ?? 'auteur inconnu'}, modifiée le ${note.updated_at.slice(0, 10)}) [id ${note.id}]`,
      '',
      note.body || 'Note vide.',
    ].join('\n')
    return { text, structured: { note: { ...meta, body: note.body } } }
  },
})
