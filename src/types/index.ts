export interface NoteType {
  id: string;
  title: string;
  content: string;
  tags: string[];
  categoryId: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface CategoryType {
  id: string;
  name: string;
  icon: string;
  order: number;
  parentId: string | null;
  children?: CategoryType[];
  createdAt: string;
  updatedAt: string;
}

export interface NoteLinkType {
  id: string;
  sourceNoteId: string;
  targetNoteId: string;
  context: string;
}
