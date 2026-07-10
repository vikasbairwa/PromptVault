export interface IPrompt {
  id: string
  title: string
  content: string
  variables: string[]
  tags: string[]
  folderId: string | null
  createdAt: number
  updatedAt: number
}

export interface IFolder {
  id: string
  name: string
  parentId: string | null
}

export type SavePromptInput = Omit<IPrompt, 'createdAt' | 'updatedAt'> & {
  createdAt?: number
}
