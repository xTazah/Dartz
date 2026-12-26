import ApiService from "./apiService";
import { CoachTips } from "../../components/coach/types";
import { ApiResponse } from "../../utils/types";

class TrainingService extends ApiService {
  constructor() {
    super("training");
  }

  /** Always the signed-in player's own tips. */
  getTips(): Promise<ApiResponse<CoachTips>> {
    return this.get("tips");
  }
}

export default TrainingService;
