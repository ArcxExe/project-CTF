import { apiRequest } from "../client";

type Access = { enabled: boolean };

function validate(access: Access) {
  if (typeof access?.enabled !== "boolean") throw new Error("Не удалось проверить доступ к Додепу");
  return access;
}

export type DodepTheme = "night" | "classic";
type ThemeState = { accountId: string; theme: DodepTheme | null };

export const dodepApi = {
  async theme(accountId: string, signal: AbortSignal, write?: DodepTheme) {
    const state = await apiRequest<ThemeState>("/api/lottery/theme", {
      signal, cache: "no-store",
      ...(write && {
        method: "PUT",
        body: JSON.stringify({ accountId, theme: write }),
        keepalive: true,
      }),
    });
    if (state?.accountId !== accountId ||
        !(state.theme === "night" || state.theme === "classic" || (!write && state.theme === null))) {
      throw new Error("Не удалось подтвердить тему аккаунта");
    }
    return state.theme;
  },
  status: (signal?: AbortSignal) => apiRequest<Access>("/api/dodep/access", { signal, cache: "no-store" }).then(validate),
  update: (enabled: boolean, signal?: AbortSignal) => apiRequest<Access>("/api/admin/dodep/access", {
    signal,
    method: "PUT",
    body: JSON.stringify({ enabled }),
  }).then(validate),
};
