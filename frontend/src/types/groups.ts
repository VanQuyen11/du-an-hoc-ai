export type StudyGroup = {
  id: string
  owner_id: string
  name: string
  description: string
  invite_expires_at: string | null
  created_at: string
}

export type GroupMember = {
  user_id: string
  display_name: string | null
  progress_shared: boolean
  joined_at: string
}

export type GroupThread = {
  id: string
  group_id: string
  lesson_id: string
  author_id: string
  title: string
  body_md: string
  is_question: boolean
  accepted_comment_id: string | null
  created_at: string
  updated_at: string
}

export type GroupComment = {
  id: string
  thread_id: string
  author_id: string
  parent_id: string | null
  body_md: string
  created_at: string
  updated_at: string
}

export type GroupGoal = {
  id: string
  group_id: string
  title: string
  module_id: string | null
  due_date: string
  created_at: string
}

export type SharedGroupNote = {
  note_id: string
  user_id: string
  lesson_id: string
  body_md: string
  created_at: string
}

export type GroupGoalProgress = { goal_id: string; user_id: string; completed: number; total: number }
export type CreatedGroup = { group_id: string; code: string }

type Table<Row, Insert, Update = Partial<Insert>> = { Row: Row; Insert: Insert; Update: Update; Relationships: [] }

export type GroupTables = {
  study_groups: Table<StudyGroup, never, { name?: string; description?: string }>
  group_members: Table<Omit<GroupMember, 'display_name'> & { group_id: string }, never, { progress_shared?: boolean }>
  group_threads: Table<GroupThread, { group_id: string; lesson_id: string; title: string; body_md: string; is_question?: boolean }, { title?: string; body_md?: string }>
  group_comments: Table<GroupComment, { thread_id: string; parent_id?: string | null; body_md: string }, { body_md?: string }>
  group_note_shares: Table<{ group_id: string; note_id: string; user_id: string; created_at: string }, { group_id: string; note_id: string }, never>
  group_goals: Table<GroupGoal, { group_id: string; title: string; module_id?: string | null; due_date: string }, { title?: string; module_id?: string | null; due_date?: string }>
}

export type GroupFunctions = {
  create_study_group: { Args: { p_name: string; p_description?: string }; Returns: CreatedGroup[] }
  join_study_group: { Args: { p_code: string }; Returns: string }
  rotate_group_code: { Args: { p_group_id: string; p_days?: number | null; p_revoke?: boolean }; Returns: string | null }
  transfer_group_ownership: { Args: { p_group_id: string; p_user_id: string }; Returns: undefined }
  remove_group_member: { Args: { p_group_id: string; p_user_id: string }; Returns: undefined }
  mark_group_answer: { Args: { p_thread_id: string; p_comment_id: string | null }; Returns: undefined }
  get_group_members: { Args: { p_group_id: string }; Returns: GroupMember[] }
  get_group_shared_notes: { Args: { p_group_id: string }; Returns: SharedGroupNote[] }
  get_group_goal_progress: { Args: { p_group_id: string }; Returns: GroupGoalProgress[] }
}
