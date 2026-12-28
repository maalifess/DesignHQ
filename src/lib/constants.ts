import type { EventKind, LookStatus, MaterialKind, MaterialStatus, PatternStage, Project, TaskStatus } from './types'

export const STAGES = ['Ideation', 'Mood board', 'Sketching', 'Fabric', 'Patternmaking', 'Sampling', 'Fitting', 'Production', 'Finished'] as const
export const stageName = (n: number) => STAGES[Math.min(Math.max(n, 1), 9) - 1]
export const stagePercent = (n: number) => Math.round((Math.min(Math.max(n, 1), 9) / 9) * 100)
export const isFinished = (p: Pick<Project, 'stage_num'>) => p.stage_num >= 9

export const COLLECTION_CATEGORIES = ['Assignment', 'Project', 'Mid Term', 'Final Term', 'Personal', 'Collection', 'Collaboration', 'Competition']
export const GARMENT_TYPES = ['Dress', 'Gown', 'Top', 'Blouse', 'Shirt', 'Jacket', 'Coat', 'Trousers', 'Skirt', 'Jumpsuit', 'Kameez', 'Shalwar', 'Sari', 'Lehenga', 'Dupatta', 'Knitwear', 'Accessory', 'Other']
export const NOTE_CATEGORIES = ['General', 'Fitting Notes', 'Pattern Adjustments', 'Research', 'Class', 'Construction']

export const LOOK_STATUS: Record<LookStatus, string> = { design: 'Design', toile: 'Toile', cutting: 'Cutting', sewing: 'Sewing', finished: 'Finished' }
export const PATTERN_STAGE: Record<PatternStage, string> = { draft: 'Draft', toile: 'Toile', corrected: 'Corrected', final: 'Final' }
export const TASK_STATUS: Record<TaskStatus, string> = { todo: 'To do', doing: 'Doing', done: 'Done' }
export const EVENT_KIND: Record<EventKind, string> = { deadline: 'Deadline', class: 'Class', fitting: 'Fitting', event: 'Event' }
export const MATERIAL_KIND: Record<MaterialKind, string> = { fabric: 'Fabric', lining: 'Lining', trim: 'Trim', notion: 'Notion', tool: 'Tool', other: 'Other' }
export const MATERIAL_STATUS: Record<MaterialStatus, string> = { to_buy: 'To buy', ordered: 'Ordered', in_hand: 'In hand' }

export const CURRENCIES: [code: string, name: string][] = [['PKR', 'Pakistani rupee'], ['AED', 'UAE dirham'], ['AUD', 'Australian dollar'], ['BDT', 'Bangladeshi taka'], ['CAD', 'Canadian dollar'], ['CNY', 'Chinese yuan'], ['EUR', 'Euro'], ['GBP', 'British pound'], ['INR', 'Indian rupee'], ['JPY', 'Japanese yen'], ['QAR', 'Qatari riyal'], ['SAR', 'Saudi riyal'], ['TRY', 'Turkish lira'], ['USD', 'US dollar']]

export const BODY_MEASUREMENTS = [
  { id: 'bust', name: 'Bust' }, { id: 'underbust', name: 'Under bust' }, { id: 'waist', name: 'Waist' },
  { id: 'high_hip', name: 'High hip' }, { id: 'hip', name: 'Hip' }, { id: 'shoulder', name: 'Shoulder width' },
  { id: 'back_width', name: 'Back width' }, { id: 'nape_waist', name: 'Nape to waist' }, { id: 'shoulder_bust', name: 'Shoulder to bust point' },
  { id: 'arm_length', name: 'Arm length' }, { id: 'upper_arm', name: 'Upper arm' }, { id: 'wrist', name: 'Wrist' }, { id: 'neck', name: 'Neck' },
  { id: 'waist_knee', name: 'Waist to knee' }, { id: 'waist_floor', name: 'Waist to floor' }, { id: 'inseam', name: 'Inseam' },
  { id: 'crotch_depth', name: 'Crotch depth' }, { id: 'thigh', name: 'Thigh' }, { id: 'height', name: 'Height' },
] as const
