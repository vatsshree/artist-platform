interface JudgeLabelSource {
  judge?: {
    label?: string | null;
  } | null;
}

const LEGACY_LOCAL_JUDGE_LABEL =
  "Independent OpenCLIP (topic relevance) and LAION Aesthetic Predictor (aesthetic) AI evaluation.";

export function getAiJudgeLabel(evaluation: JudgeLabelSource): string {
  const savedLabel = evaluation.judge?.label?.trim();
  return savedLabel || LEGACY_LOCAL_JUDGE_LABEL;
}
