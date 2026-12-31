import axios, { AxiosError } from "axios";
import { ApiResponse } from "../../utils/types";
import { sendAuthorized } from "../authToken";

abstract class ApiService {
  protected BaseURL: string;

  constructor(path: string) {
    axios.defaults.withCredentials = true;

    if (!path.endsWith("/")) path += "/";

    this.BaseURL = process.env.NEXT_PUBLIC_BASE_URL + path;
  }

  protected async post(
    endpoint: string,
    payload?: any,
    withCredentials: boolean = true
  ): Promise<ApiResponse<any>> {
    try {
      const response = await sendAuthorized((headers) =>
        axios.post<any>(`${this.BaseURL}${endpoint}`, payload, {
          withCredentials,
          headers,
        })
      );
      return { data: response.data, status: response.status };
    } catch (error) {
      this.handleError(error);
      throw error;
    }
  }

  protected async get<T>(endpoint: string): Promise<ApiResponse<T>> {
    try {
      const response = await sendAuthorized((headers) =>
        axios.get<T>(`${this.BaseURL}${endpoint}`, { headers })
      );
      return { data: response.data, status: response.status };
    } catch (error) {
      this.handleError(error);
      throw error;
    }
  }

  protected async delete<T>(
    endpoint: string,
    payload?: T
  ): Promise<ApiResponse<T>> {
    try {
      const response = await sendAuthorized((headers) =>
        axios.delete<T>(`${this.BaseURL}${endpoint}`, { data: payload, headers })
      );
      return { data: response.data, status: response.status };
    } catch (error) {
      this.handleError(error);
      throw error;
    }
  }

  protected async put<T>(
    endpoint: string,
    payload?: T,
    withCredentials: boolean = true
  ): Promise<ApiResponse<T>> {
    try {
      const response = await sendAuthorized((headers) =>
        axios.put<T>(`${this.BaseURL}${endpoint}`, payload, {
          withCredentials,
          headers,
        })
      );
      return { data: response.data, status: response.status };
    } catch (error) {
      this.handleError(error);
      throw error;
    }
  }

  protected handleError(error: unknown) {
    if (axios.isAxiosError(error)) {
      const axiosError = error as AxiosError;
      console.error(
        "API Error:",
        axiosError.response?.data || axiosError.message
      );
    } else {
      console.error("Unexpected Error:", error);
    }
  }
}

export default ApiService;
