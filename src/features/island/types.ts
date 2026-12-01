/**
 * Contrat partagé de l'île (src/features/island) : états, activités, notifications, sessions Claude Code.
 * Source de vérité visuelle : design/prototypes/ile-sordulo-os.html (objets S, SH, NOTIFS, PROGS, RANK, INTERRUPT).
 * Ce fichier n'importe ni React ni Tauri : il est utilisé par la coordination (coordinator/), le rendu (view/),
 * le contrôleur Tauri (controller/), le labo (lab/) et le jardin (garden/).
 */

import type { CallService, ClaudeQuestion, MusicCommand, MusicLevels } from '../../shared/desktop-contract'

export type { MusicLevels }

/**
 * Dernière analyse du vrai son (Windows), lue à chaque image par la boucle de l'île et par le jardin, hors de
 * React (≈ 30 par seconde : pas de rendu React par analyse). Objet stable, fourni par la source « musique ».
 */
export interface MusicLevelsReader {
  /** Analyse récente, ou null (pas d'analyse depuis un moment : égaliseur et hochement simulés). */
  get(nowMs: number): MusicLevels | null
  /**
   * Phase 0..1 du temps d'après le tempo du morceau (Deezer, `tempoBpm`) et sa position, pour quand le vrai
   * son n'en donne pas (musique sur un autre appareil, macOS, vrai son sans tempo stable). null : musique non
   * montrée, en pause, tempo ou position inconnus (tempo fixe).
   */
  tempoPhase(nowMs: number): number | null
}

export type { MusicCommand }

/** Variante de forme : Windows (bord haut de l'écran) ou Mac (autour de l'encoche de la caméra). */
export type IslandPlatform = 'win' | 'mac'

/** Bord de l'écran où l'île est collée (contrat : IslandEdge). */
export type { IslandEdge } from '../../shared/desktop-contract'

/** État affiché dans l'île (prototype : variable `state`). */
export type IslandState =
  | 'repos'
  | 'appel'
  | 'meet'
  | 'music'
  | 'progress'
  | 'notif'
  | 'agent'
  | 'agentAsk'
  | 'multi'
  | 'dragWake'
  | 'dragOver'
  /** Décision à prendre dans l'île (rangement d'un fichier, proposition de l'IA) : voir IslandChoice. */
  | 'choice'
  /** Validation des tickets proposés dans l'île, un à la fois (« Valider ici » de la notification tickets). */
  | 'review'

/** États qui passent par-dessus l'activité principale (prototype : `isOverlay`). */
export type IslandOverlay = 'appel' | 'notif' | 'agentAsk' | 'dragWake' | 'dragOver' | 'choice' | 'review'

/**
 * Clé de taille (prototype : objet `S`) : l'état, plus le survol et les variantes pendant un appel.
 * `meetOpen` n'existe pas dans le prototype : survol de l'enregistrement (mêmes dimensions que `agentOpen`).
 */
export type IslandSizeKey =
  | 'repos'
  | 'peek'
  | 'appel'
  | 'meet'
  | 'meetOpen'
  | 'music'
  | 'progress'
  /**
   * Progression fermée avec un nom à montrer (déploiement) : sur Mac, l'île s'élargit de part et d'autre de
   * l'encoche (nom à gauche, anneau à droite) ; sur Windows, mêmes dimensions que `progress`.
   */
  | 'progressNamed'
  /** Survol de la progression (ajout, absent du prototype) : icône, libellé, détail et petite ligne, anneau. */
  | 'progressOpen'
  | 'agent'
  | 'agentOpen'
  | 'agentAsk'
  | 'agentAskCall'
  /** Question à choix de Claude hors appel : la hauteur de agentAskCall, sans la ligne de l'appel. */
  | 'agentQuestion'
  | 'multi'
  | 'multiOpen'
  | 'musicOpen'
  /** Musique avec des sessions Claude : même forme que music, les Claude marchent devant la pochette et les barres. */
  | 'musicGarden'
  | 'dragWake'
  | 'dragOver'
  | 'notif'
  | 'notifCall'
  /** Décision (IslandChoice) : mêmes dimensions que `appel` (« Transcrire cet appel ? »). */
  | 'choice'
  /** Validation des tickets dans l'île (carte d'un ticket et ses boutons). */
  | 'review'

// ---------------------------------------------------------------------------
// Activités : une principale dans l'île, la suivante dans la bulle à droite
// ---------------------------------------------------------------------------

/** Ordre (prototype : RANK) : appel 1, progression 2, Claude 3, musique 4. */
export type ActivityKind = 'meet' | 'progress' | 'agent' | 'multi' | 'music'

/**
 * Étapes de progression (prototype : PROGS). `deploy` : déploiement de production Vercel (source « déploiements »).
 * `file` est prévue, pas branchée.
 */
export type ProgressStage = 'upload' | 'analyse' | 'file' | 'deploy'

export interface MeetActivity {
  kind: 'meet'
  /** Nom de l'app d'appel détectée (« Discord », « Google Meet »…). */
  appName: string
  /** Service reconnu (logo et couleur de l'appel) ; null : inconnu, icône et couleur génériques. */
  service: CallService | null
  projectId: string | null
  projectName: string | null
  /** Début de l'enregistrement, epoch ms (le minuteur part de là). */
  startedAt: number
}

export interface ProgressActivity {
  kind: 'progress'
  stage: ProgressStage
  /** Libellé affiché (« Import de l'audio », « Analyse de l'appel », nom du dépôt d'un déploiement). */
  label: string
  /**
   * Ligne secondaire de la vue ouverte (survol), ex. le message du commit d'un déploiement ; absent ou null :
   * le libellé seul (import, analyse).
   */
  detail?: string | null
  /** Petite ligne discrète sous `detail` dans la vue ouverte, ex. la branche d'un déploiement ; absent ou null : rien. */
  meta?: string | null
  /** Avancement réel 0..1 quand il est connu ; null : anneau estimé à partir de `startedAt` et `estimatedMs`. */
  fraction: number | null
  /** epoch ms */
  startedAt: number
  /** Durée estimée de l'étape (ms), pour l'anneau quand `fraction` est null. */
  estimatedMs: number
  /** Entrée Sordulo OS concernée, si connue. */
  inputId?: string | null
}

export interface AgentActivity {
  kind: 'agent'
  /** Session Claude Code affichée (voir ClaudeSession.id). */
  sessionId: string
}

export interface MultiActivity {
  kind: 'multi'
}

/** Musique en lecture (ou en pause depuis peu) : les données affichées sont dans IslandMusic (view.music). */
export interface MusicActivity {
  kind: 'music'
}

/** Couleurs tirées de la pochette (couleurs CSS `rgb(…)`) : barres de l'égaliseur et pochette de repli. */
export interface MusicPalette {
  start: string
  end: string
  /**
   * Les vraies couleurs de la pochette, de 1 à 4, de la plus présente à la moins présente (la première est
   * `start`) : le dégradé en marches des barres de l'égaliseur passe par elles, des basses aux aigus. Absent
   * (données anciennes, labo) : `start` puis `end`.
   */
  colors?: readonly string[]
}

/** Lecture en cours affichée par l'île (source « musique » du contrôleur, d'après MusicState). */
export interface IslandMusic {
  title: string
  artist: string | null
  album: string | null
  /** Nom du lecteur (« Spotify »). */
  appName: string
  playing: boolean
  positionMs: number | null
  durationMs: number | null
  /** Epoch ms de positionMs ; en lecture, la position avance à partir de là. */
  positionAt: number
  /** URL (blob:) de la pochette ; null : pas de pochette (dégradé de repli). */
  artworkUrl: string | null
  /** Couleurs de la pochette ; null : tokens --island-music* par défaut. */
  palette: MusicPalette | null
  /** Boutons précédent / lecture-pause / suivant utilisables (faux : Spotify sur un autre appareil sans Premium). */
  canControl: boolean
}

export type ActivityPayload = MeetActivity | ProgressActivity | AgentActivity | MultiActivity | MusicActivity

/** Une activité en cours. `id` est stable (ex. « meet », « prog:upload », « agent », « multi »). */
export type Activity = ActivityPayload & {
  id: string
  /** Ordre d'arrivée, croissant (à rang égal, la plus récente passe devant). */
  order: number
}

// ---------------------------------------------------------------------------
// Notifications
// ---------------------------------------------------------------------------

/**
 * Catalogue (prototype : NOTIFS). Branchées : tickets, analysisError, uploadError, pendingUpload, loginRequired, callEnded,
 * recording, recordError,
 * assign, claudeDone, claudeStop, multiDone, conflict, pathCopied, digest, deployed, deployFailed, vercelReconnect.
 * Prévues, non branchées (modules à venir) : devis, paiement, echeance, rappel, relecture, fileAdded, conflictOk.
 */
export type NotificationKind =
  | 'tickets'
  | 'analysisError'
  | 'uploadError'
  | 'pendingUpload'
  | 'loginRequired'
  /** Accès au compte Spotify perdu (connecteur) : « Reconnecte Spotify », bouton vers la page Connecteurs. */
  | 'spotifyReconnect'
  /** Le micro est redevenu inactif pendant l'enregistrement : « L'appel semble terminé », bouton Arrêter. */
  | 'callEnded'
  /** « Enregistrer un appel » demandé alors qu'un enregistrement tourne déjà : bouton Arrêter. */
  | 'recording'
  /** L'enregistrement n'a pas pu démarrer ou s'arrêter (erreur Rust), sans bouton. */
  | 'recordError'
  | 'assign'
  | 'claudeDone'
  | 'claudeStop'
  | 'multiDone'
  | 'conflict'
  | 'pathCopied'
  | 'digest'
  | 'devis'
  | 'paiement'
  | 'echeance'
  | 'rappel'
  /** Déploiement de production Vercel en ligne : « X est en ligne », bouton Ouvrir (adresse de production). */
  | 'deployed'
  /** Déploiement de production Vercel en échec : bouton « Voir les logs ». */
  | 'deployFailed'
  /** Jeton Vercel refusé (connecteur) : « Reconnecte Vercel », bouton vers la page Connecteurs. */
  | 'vercelReconnect'
  | 'relecture'
  | 'fileAdded'
  | 'conflictOk'
  /** Rangement des fichiers déposés sur la zone « Ranger » : rangé, à vérifier, échec, annulé (drop/filing.ts). */
  | 'filing'
  /** Notification de la base (table notifications) : passage de main d'un collègue ou de l'IA (appNotifications/logic.ts). */
  | 'appNotification'
  /** Mail d'un contact client (Gmail) : « Ibé a envoyé un retour », boutons Analyser et Ignorer. */
  | 'mailFeedback'
  /** Relance unique et regroupée des mails clients restés sans réponse : « 2 mails clients pas encore traités ». */
  | 'mailReminder'
  /** Accès Google (Agenda ou Gmail) refusé : « Reconnecte Google Agenda », bouton vers la page Connecteurs. */
  | 'googleReconnect'

/** Icônes de l'île (prototype : objet I, tracés 24 × 24 en trait). */
export type IslandIconName =
  | 'check'
  | 'euro'
  | 'clock'
  | 'cal'
  | 'tickets'
  | 'agent'
  | 'upload'
  | 'sun'
  | 'cloud'
  | 'vercel'
  | 'bell'
  | 'alert'
  | 'folder'
  /** Enveloppe : mail d'un client (Gmail). */
  | 'mail'
  /** Croix : passer la notification affichée. */
  | 'close'

/** Couleur d'accent d'une notification ou d'une progression ; chaque valeur correspond à un token `--island-*`. */
export type IslandTone = 'neutral' | 'success' | 'alert' | 'danger' | 'info' | 'claude' | 'analysis' | 'call'

export type NotificationVisual =
  | { type: 'icon'; icon: IslandIconName }
  | { type: 'avatar'; initials: string }
  | { type: 'claude' }

/** Ce que fait le bouton de la notification. Le contrôleur exécute l'action, la coordination ne fait que la porter. */
export type NotificationAction =
  | { type: 'dismiss' }
  /** Montre la fenêtre principale sur cette route (ex. écran de validation). */
  | { type: 'openMain'; route: string }
  /** Arrête l'enregistrement en cours puis l'envoie. */
  | { type: 'stopRecording' }
  /** Relance l'envoi de l'enregistrement en attente. */
  | { type: 'retryUpload' }
  /** Relance l'analyse d'une entrée en erreur. */
  | { type: 'retryAnalysis'; inputId: string }
  /** Ouvre l'île sur la liste des sessions Claude Code. */
  | { type: 'showSessions' }
  /** Met au premier plan la fenêtre VS Code (ou l'app) de cette session Claude Code. */
  | { type: 'openSession'; sessionId: string }
  /** Prévu (rappel de call) : rejoindre l'appel. */
  | { type: 'openUrl'; url: string }
  /**
   * Annule des rangements (fichiers déposés sur « Ranger ») : chaque dépôt redevient « à ranger ». `ruleIds` :
   * règles « Toujours » créées par ce rangement, révoquées avec lui.
   */
  | { type: 'undoFiling'; intakeIds: readonly string[]; ruleIds: readonly string[] }
  /** Relance l'envoi ou le classement des fichiers en échec d'un lot déposé sur « Ranger ». */
  | { type: 'retryFiling'; batchId: string }
  /** Remontre une décision mise de côté (IslandChoice), comme « Répondre » pour une demande d'autorisation. */
  | { type: 'showChoice'; choiceId: string }
  /** Notification de la base : la marque lue et ouvre la fenêtre principale sur son lien (s'il y en a un). */
  | { type: 'openNotification'; notificationId: string; route: string | null }
  /** Annule une proposition de l'IA appliquée (rpc undo_ai_proposal). */
  | { type: 'undoProposal'; proposalId: string; notificationId: string | null }
  /** Ouvre l'île sur la validation des tickets proposés de cette entrée (« Valider ici »). */
  | { type: 'reviewHere'; inputId: string }
  /** Crée une entrée écrite à partir de ce mail Gmail et lance l'analyse (« Analyser »). */
  | { type: 'analyzeMail'; messageId: string }
  /** Ne propose plus ce mail (« Ignorer »). */
  | { type: 'ignoreMail'; messageId: string }
  /** Relance des mails non traités : les repropose un par un. */
  | { type: 'showPendingMails' }

export interface IslandNotification {
  /** Unique par notification émise. */
  id: string
  kind: NotificationKind
  visual: NotificationVisual
  tone: IslandTone
  title: string
  subtitle: string
  /** Libellé du bouton ; null : pas de bouton. */
  button: string | null
  action: NotificationAction
  /**
   * Deuxième bouton, à gauche du premier (« Ignorer » à côté d'« Analyser », « Ouvrir » à côté de « Valider
   * ici »). Absent ou null : un seul bouton.
   */
  secondary?: { label: string; action: NotificationAction } | null
  /** Durée d'affichage (ms) : 4 500 par défaut, 7 000 pour les rappels et les tickets à valider. */
  durationMs: number
  /** Passe devant tout le reste (prototype : INTERRUPT). Vrai pour `rappel`. */
  interrupt: boolean
}

// ---------------------------------------------------------------------------
// Décisions dans l'île
// ---------------------------------------------------------------------------

/**
 * Décision à prendre dans l'île (état `choice`), sur le modèle de « Transcrire cet appel ? » : petite ligne,
 * titre, case « Toujours » facultative, bouton secondaire facultatif et bouton principal. En file avec les
 * demandes d'autorisation (passe avant les notifications), mise de côté sans le curseur sur l'île
 * (CHOICE_IDLE_MS de la coordination). La source qui l'a demandée la reconnaît à son `id`.
 */
export interface IslandChoice {
  /** Unique ; préfixé par la source (« filing:… », « proposal:… »). */
  id: string
  icon: IslandIconName
  tone: IslandTone
  /** Petite ligne au-dessus du titre (« Classé par l'IA · devis-ibe.pdf »). */
  eyebrow: string
  /** Titre (« Devis D-2026-012 · Ibé › App Ibé »). */
  title: string
  /** Case « Toujours » ; null : pas de case. `hint` : ce qu'elle fait (nom accessible et infobulle). */
  always: { label: string; hint: string } | null
  /** Bouton secondaire (Modifier, Vérifier, Refuser) ; null : aucun. */
  secondary: string | null
  /** Bouton principal (Ranger, Tout ranger, Valider). */
  primary: string
}

/** primary / secondary : boutons ; dismiss : Échap (plus tard). */
export type ChoiceDecision = 'primary' | 'secondary' | 'dismiss'

// ---------------------------------------------------------------------------
// Claude Code
// ---------------------------------------------------------------------------

/** `background` : tour fini mais Claude patiente (shell ou sous-agent lancé en arrière-plan). */
export type ClaudeSessionStatus = 'working' | 'waiting' | 'background' | 'done' | 'idle' | 'sleep'

/**
 * Ce que fait Claude, tiré de l'outil en cours (claude/steps.ts, `toolActivity`) : animation du Claude de l'île.
 * `think` : entre deux outils (après un prompt ou la fin d'un outil, Claude réfléchit).
 */
export type ClaudeActivity = 'read' | 'search' | 'write' | 'command' | 'web' | 'think' | 'subagent'

export interface ClaudeSession {
  /** session_id de Claude Code. */
  id: string
  /** Nom du projet : projet Sordulo OS si un nom correspond au dossier, sinon nom du dossier. */
  projectName: string
  projectId: string | null
  cwd: string
  branch: string | null
  /** Ce que la session fait (début du premier prompt), affiché dans `multi`. */
  task: string | null
  /** Étape en cours tirée du dernier outil (« Lit CLAUDE.md », « Modifie src/… », « Lance npm run typecheck »). */
  step: string | null
  status: ClaudeSessionStatus
  /** epoch ms */
  startedAt: number
  /** Modifie un fichier modifié aussi par une autre session. */
  conflict: boolean
  /** Bloquée (outil en erreur, commande refusée). */
  error: boolean
  /** Sous-agents en cours (jardin). */
  subagents: number
  /**
   * Ce que fait Claude pendant le tour (animation du Claude de l'île et du jardin), d'après le dernier outil ;
   * absent ou null hors du travail. À lire avec `liveActivity` (claude/steps.ts) et `activityAt`.
   */
  activity?: ClaudeActivity | null
  /** epoch ms de la fin du dernier outil ; null pendant qu'il tourne (l'activité tient tant qu'il tourne). */
  activityAt?: number | null
}

/** Demande d'autorisation (hook PermissionRequest) en attente d'une réponse dans l'île. */
export interface PermissionAsk {
  /** requestId du relais, à renvoyer avec la décision. */
  id: string
  sessionId: string
  toolName: string
  /** Ce qui est demandé, affiché dans le bloc de code (« npm run build », « src/app/App.tsx »). */
  summary: string
  /** Sous-titre (« Lancer une commande dans PDS OS »). */
  title: string
  /** epoch ms */
  receivedAt: number
  /** epoch ms : au-delà, le relais a rendu la main au terminal (CLAUDE_PERMISSION_TIMEOUT_MS, 10 min). */
  expiresAt: number
  /** Questions à choix de Claude (outil AskUserQuestion) : on choisit dans l'île au lieu d'autoriser. */
  questions: readonly ClaudeQuestion[] | null
}

/** Réponses aux questions à choix : texte de la question → choix (plusieurs : « A, B »). */
export type QuestionAnswers = Record<string, string>

export type PermissionDecision = 'allow' | 'deny' | 'later'

// ---------------------------------------------------------------------------
// Instantané de la coordination, lu par le rendu
// ---------------------------------------------------------------------------

export interface IslandSnapshot {
  /** État à afficher. */
  state: IslandState
  /** Activité principale (dans l'île) ; null au repos. */
  primary: Activity | null
  /**
   * Toujours null : plus de deuxième bulle à côté de l'île (décision de Maël, 21/11). Champ gardé pour le rendu
   * de la bulle, qui ne s'affiche donc plus.
   */
  secondary: Activity | null
  /**
   * Les autres activités, dans l'ordre : sous l'appel au survol (meetOpen) ; avec la musique, les sessions
   * Claude marchent en bas de l'île (jardin).
   */
  background: readonly Activity[]
  /** Nombre total d'activités ; badge « +N » de la bulle = activityCount - 2 quand > 2. */
  activityCount: number
  /** Activité épinglée par un clic sur la bulle. */
  pinnedId: string | null
  /** Notification affichée (state === 'notif'). */
  notification: IslandNotification | null
  /** Une notification ou une demande s'affiche pendant un appel : ligne d'appel au-dessus (tailles notifCall, agentAskCall). */
  withCall: boolean
  /** Demande d'autorisation affichée (state === 'agentAsk'). */
  ask: PermissionAsk | null
  /** « 1 sur N » quand d'autres interruptions attendent derrière la demande affichée. */
  askPosition: { index: number; total: number } | null
  /** Mode concentration : les notifications attendent la fin de l'appel. */
  focusMode: boolean
  /** Décision affichée (state === 'choice'). */
  choice: IslandChoice | null
  /** Des notifications attendent que le curseur quitte l'île (rien ne s'affiche sous le curseur). */
  heldByHover: boolean
}
