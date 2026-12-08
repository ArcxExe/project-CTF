import { apiRequest } from "@/shared/api/client";

export const DEFAULT_CTF_NORM = 40;
export const MIN_CTF_NORM = 1;
export const MAX_CTF_NORM = 100000;

export interface CourseSettings {
  ctfNorm: number;
  updatedAt?: string | null;
}

export const gradingSettingsApi = {
  async get(): Promise<CourseSettings> {
    const response = await apiRequest<Partial<CourseSettings>>("/api/grading-settings");
    const ctfNorm = Number(response?.ctfNorm);
    return {
      ctfNorm:
        Number.isInteger(ctfNorm) && ctfNorm >= MIN_CTF_NORM && ctfNorm <= MAX_CTF_NORM
          ? ctfNorm
          : DEFAULT_CTF_NORM,
      updatedAt: response?.updatedAt ?? null,
    };
  },

  async update(ctfNorm: number): Promise<CourseSettings> {
    const response = await apiRequest<Partial<CourseSettings>>("/api/admin/grading-settings", {
      method: "PUT",
      body: JSON.stringify({ ctfNorm }),
    });
    const savedNorm = Number(response?.ctfNorm);
    return {
      ctfNorm:
        Number.isInteger(savedNorm) && savedNorm >= MIN_CTF_NORM && savedNorm <= MAX_CTF_NORM
          ? savedNorm
          : ctfNorm,
      updatedAt: response?.updatedAt ?? null,
    };
  },
};
