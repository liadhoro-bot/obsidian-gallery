// A next step the painter set for themselves from the dashboard's + button.
// While one is active it replaces the Recommended Action card.
export type CustomNextAction = {
  id: string
  title: string
  note: string | null
  unitId: string | null
  unitName: string | null
  createdAt: string
}

export const CUSTOM_NEXT_ACTION_TITLE_MAX = 140
export const CUSTOM_NEXT_ACTION_NOTE_MAX = 500
