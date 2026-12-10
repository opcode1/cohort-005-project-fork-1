import { Card, CardContent, CardHeader } from "~/components/ui/card";
import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import { Label } from "~/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "~/components/ui/select";
import { GripVertical, Plus, Trash2 } from "lucide-react";
import {
  DragDropContext,
  Droppable,
  Draggable,
  type DropResult,
} from "@hello-pangea/dnd";
import { QuestionType } from "~/db/schema";
import type {
  WizardQuestion,
  WizardState,
} from "~/components/quiz-builder/wizard-types";

export function renderStep2({
  wizard,
  addQuestion,
  removeQuestion,
  updateQuestion,
  handleQuestionDragEnd,
}: {
  wizard: WizardState;
  addQuestion: () => void;
  removeQuestion: (questionId: string) => void;
  updateQuestion: (
    questionId: string,
    updates: Partial<WizardQuestion>
  ) => void;
  handleQuestionDragEnd: (result: DropResult) => void;
}) {
  return (
    <div className="space-y-4">
      <Card>
        <CardHeader>
          <h2 className="text-lg font-semibold">Questions</h2>
          <p className="text-sm text-muted-foreground">
            Add questions to your quiz. Drag to reorder. You&apos;ll set answer
            options in the next step.
          </p>
        </CardHeader>
        <CardContent className="space-y-4">
          {wizard.questions.length === 0 && (
            <p className="text-sm text-muted-foreground">
              No questions added yet. Click &quot;Add Question&quot; to get
              started.
            </p>
          )}

          <DragDropContext onDragEnd={handleQuestionDragEnd}>
            <Droppable droppableId="quiz-questions" type="question">
              {(provided) => (
                <div
                  ref={provided.innerRef}
                  {...provided.droppableProps}
                  className="space-y-4"
                >
                  {wizard.questions.map((q, idx) => (
                    <Draggable key={q.id} draggableId={q.id} index={idx}>
                      {(dragProvided, snapshot) => (
                        <div
                          ref={dragProvided.innerRef}
                          {...dragProvided.draggableProps}
                          className={`flex items-start gap-3 rounded-lg border p-4 ${
                            snapshot.isDragging
                              ? "bg-muted shadow-lg ring-2 ring-primary/20"
                              : ""
                          }`}
                        >
                          <div
                            {...dragProvided.dragHandleProps}
                            className="mt-2 cursor-grab text-muted-foreground hover:text-foreground"
                          >
                            <GripVertical className="size-4" />
                          </div>
                          <span className="mt-2 flex size-6 shrink-0 items-center justify-center rounded-full bg-muted text-xs font-medium">
                            {idx + 1}
                          </span>
                          <div className="flex-1 space-y-3">
                            <Input
                              value={q.text}
                              onChange={(e) =>
                                updateQuestion(q.id, {
                                  text: e.target.value,
                                })
                              }
                              placeholder="Enter question text..."
                            />
                            <div className="flex items-center gap-2">
                              <Label className="text-xs text-muted-foreground">
                                Type:
                              </Label>
                              <Select
                                value={q.type}
                                onValueChange={(val) =>
                                  updateQuestion(q.id, {
                                    type: val as QuestionType,
                                  })
                                }
                              >
                                <SelectTrigger className="w-48">
                                  <SelectValue />
                                </SelectTrigger>
                                <SelectContent>
                                  <SelectItem
                                    value={QuestionType.MultipleChoice}
                                  >
                                    Multiple Choice
                                  </SelectItem>
                                  <SelectItem value={QuestionType.TrueFalse}>
                                    True / False
                                  </SelectItem>
                                </SelectContent>
                              </Select>
                            </div>
                          </div>
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => removeQuestion(q.id)}
                            className="text-destructive hover:text-destructive"
                          >
                            <Trash2 className="size-4" />
                          </Button>
                        </div>
                      )}
                    </Draggable>
                  ))}
                  {provided.placeholder}
                </div>
              )}
            </Droppable>
          </DragDropContext>

          <Button variant="outline" onClick={addQuestion}>
            <Plus className="mr-1.5 size-4" />
            Add Question
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}
