import { NewTrainingResult, TrainingResult } from "../../gameLogic/training";
import { Query, queryCache } from "./queryCache";
import TrainingService from "./trainingService";

const trainingService = new TrainingService();

/** Not under `stats/`: matches don't change practice results. */
export const trainingResultsQuery = (userId: number): Query<TrainingResult[]> => ({
  key: `training/${userId}/results`,
  staleTime: 30_000,
  fetch: async () => (await trainingService.getResults()).data ?? [],
});

export async function saveTrainingResult(userId: number, result: NewTrainingResult): Promise<TrainingResult> {
  const saved: TrainingResult = (await trainingService.saveResult(result)).data;
  queryCache.invalidate(`training/${userId}`);
  return saved;
}
