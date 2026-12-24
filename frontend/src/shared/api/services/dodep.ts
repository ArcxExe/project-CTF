import { apiRequest } from "../client";

type Access = { enabled: boolean };

function validate(access: Access) {
  if (typeof access?.enabled !== "boolean") throw new Error("Не удалось проверить доступ к Додепу");
  return access;
}

export const dodepApi = {
  status: (signal?: AbortSignal) => apiRequest<Access>("/api/dodep/access", { signal, cache: "no-store" }).then(validate),
  update: (enabled: boolean, signal?: AbortSignal) => apiRequest<Access>("/api/admin/dodep/access", {
    signal,
    method: "PUT",
    body: JSON.stringify({ enabled }),
  }).then(validate),
};
