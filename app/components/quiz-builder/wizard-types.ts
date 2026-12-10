import type { QuestionType } from "~/db/schema";

// ─── Types for wizard state ───

export interface WizardOption {
  id: string;
  text: string;
  isCorrect: boolean;
}

export interface WizardQuestion {
  id: string;
  text: string;
  type: QuestionType;
  options: WizardOption[];
}

export interface WizardState {
  title: string;
  passingScore: number;
  questions: WizardQuestion[];
}
