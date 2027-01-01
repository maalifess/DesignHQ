// Row shapes for every table in supabase/migrations. Dates are 'YYYY-MM-DD', timestamps ISO strings.
export interface Swatch { name: string; hex: string }
interface Base { id: string; created_at: string; updated_at: string }
interface Trashable { deleted_at: string | null }

/** What she told us in the welcome. Everything is optional. */
export interface About {
  level?: 'studying' | 'working' | 'love' | 'teaching'
  makes?: string[]; palette?: Swatch[]; best_time?: 'morning' | 'afternoon' | 'evening' | 'night'
  weekly_hours?: number; focus?: string[]; steps_hidden?: boolean
}
export interface Profile extends Base {
  full_name: string | null; display_name: string | null; university: string | null; program: string | null
  bio: string | null; avatar_path: string | null; units: 'cm' | 'in'; currency: string; week_starts_on: number
  portfolio_slug: string | null; portfolio_title: string | null; portfolio_bio: string | null
  portfolio_email: string | null; portfolio_instagram: string | null; portfolio_published: boolean
  onboarded_at: string | null; about: About
}
/** A collection. `season` holds the course or season text; `stage_num` is 1–9, see STAGES. */
export interface Project extends Base, Trashable {
  code: string | null; title: string; category: string | null; season: string | null; description: string
  stage_num: number; palette: Swatch[]; due_on: string | null; cover_path: string | null
  budget: number | null; archived_at: string | null
}
export type LookStatus = 'design' | 'toile' | 'cutting' | 'sewing' | 'finished'
export interface LookMeasurement { name: string; value: string }
export interface Look extends Base, Trashable {
  project_id: string; name: string; garment_type: string; description: string; fabric: string; construction: string
  status: LookStatus; image_path: string | null; measurements: LookMeasurement[]; position: number
}
export interface Sketch extends Base, Trashable {
  project_id: string | null; look_id: string | null; title: string; garment_type: string | null
  image_path: string | null; notes: string; favourite: boolean
}
/** `document` (the editable strokes) is left out of lists because it can be large. Load it with useRow('sketches', id). */
export interface SketchFull extends Sketch { document: unknown | null }
export interface PatternPiece { name: string; cut: number; onFold: boolean; fabric: string; notes: string }
export interface SizeChart { unit: 'cm' | 'in'; sizes: string[]; base: string; rows: { name: string; base: number; step: number }[] }
export type PatternStage = 'draft' | 'toile' | 'corrected' | 'final'
export interface Pattern extends Base, Trashable {
  project_id: string | null; pattern_no: string | null; title: string; category: string | null; description: string | null
  measurements: string | null; fabric: string | null; notions: string | null; image_path: string | null
  file_path: string | null; file_name: string | null; stage: PatternStage; seam_allowance_mm: number
  pieces_list: PatternPiece[]; size_chart: SizeChart | null
}
/** `doc` is TipTap JSON; `body` is its plain text (search, previews). Old notes may have body text and a null doc. */
export interface Note extends Base, Trashable {
  project_id: string | null; title: string; category: string | null; look_ref: string | null
  body: string; doc: Record<string, unknown> | null; pinned: boolean
}
export type EventKind = 'deadline' | 'class' | 'fitting' | 'event'
/** Dated things on the calendar. */
export interface StudioEvent extends Base, Trashable {
  project_id: string | null; title: string; detail: string | null; due_on: string; due_time: string | null
  kind: EventKind; done: boolean
}
export type TaskStatus = 'todo' | 'doing' | 'done'
export interface Task extends Base, Trashable {
  project_id: string | null; title: string; notes: string; status: TaskStatus; priority: 'low' | 'normal' | 'high'
  due_on: string | null; position: number; completed_at: string | null
}
/** At most one row has ended_at = null: the running timer. */
export interface TimeEntry extends Base { project_id: string | null; note: string; started_at: string; ended_at: string | null }
export interface BoardItem {
  id: string; type: 'image' | 'note' | 'colour' | 'text'
  x: number; y: number; w: number; h: number; rotation: number; z: number
  path?: string; text?: string; hex?: string; name?: string
}
export interface Moodboard extends Base, Trashable {
  project_id: string | null; title: string; description: string; background: string; items: BoardItem[]; palette: Swatch[]
}
export interface Inspiration extends Base, Trashable {
  project_id: string | null; title: string; image_path: string; source_url: string | null; tags: string[]
  palette: Swatch[]; width: number | null; height: number | null
}
export type MaterialKind = 'fabric' | 'lining' | 'trim' | 'notion' | 'tool' | 'other'
export type MaterialStatus = 'to_buy' | 'ordered' | 'in_hand'
export interface Material extends Base, Trashable {
  project_id: string | null; name: string; kind: MaterialKind; status: MaterialStatus; quantity: number; unit: string
  unit_cost: number; supplier: string; url: string | null; colour: string | null; image_path: string | null; notes: string
}
/** Measurements are always stored in cm, keyed by the ids in BODY_MEASUREMENTS. */
export interface FitProfile extends Base, Trashable {
  name: string; kind: 'model' | 'client' | 'dress_form' | 'self'; measurements: Record<string, number>; notes: string; image_path: string | null
}
/** Images live in the PUBLIC "portfolio" bucket. Build URLs with publicUrl(path). */
export interface PortfolioImage { path: string; alt: string }
export interface PortfolioPiece extends Base, Trashable {
  project_id: string | null; title: string; description: string; year: number | null; credits: string
  images: PortfolioImage[]; position: number; visible: boolean
}

export interface Tables {
  profiles: Profile; projects: Project; looks: Look; sketches: Sketch; patterns: Pattern; notes: Note
  deadlines: StudioEvent; tasks: Task; time_entries: TimeEntry; moodboards: Moodboard; inspiration: Inspiration
  materials: Material; fit_profiles: FitProfile; portfolio_pieces: PortfolioPiece
}
export type TableName = keyof Tables
