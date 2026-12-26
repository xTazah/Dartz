import ApiService from "./apiService";
import { CoachTips } from "../../components/coach/types";
import { NewTrainingResult, TrainingResult } from "../../gameLogic/training";
import { ApiResponse } from "../../utils/types";

class TrainingService extends ApiService {
  constructor() {
    super("training");
  }

  /** Always the signed-in player's own tips. */
  getTips(): Promise<ApiResponse<CoachTips>> {
    return this.get("tips");
  }

  /** The signed-in player's own drill results, newest first. */
  getResults(): Promise<ApiResponse<TrainingResult[]>> {
    return this.get("results");
  }

  saveResult(result: NewTrainingResult): Promise<ApiResponse<TrainingResult>> {
    return this.post("results", result);
  }
}

export default TrainingService;
