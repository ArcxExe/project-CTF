import { useEffect, useRef } from "react";
import { useToastStore } from "@/entities/notification/model/toastStore";
import "./Toaster.css";

const TOAST_LIFETIME_MS = 3000;

export const Toaster = () => {
  const { items, remove } = useToastStore();
  const timersRef = useRef<Map<string, number>>(new Map());

  // One independent timer per toast: start it only for new ids so existing toasts are never restarted.
  useEffect(() => {
    const timers = timersRef.current;
    const activeIds = new Set(items.map((item) => item.id));

    items.forEach((item) => {
      if (!timers.has(item.id)) {
        const timerId = window.setTimeout(() => {
          timers.delete(item.id);
          remove(item.id);
        }, TOAST_LIFETIME_MS);
        timers.set(item.id, timerId);
      }
    });

    timers.forEach((timerId, id) => {
      if (!activeIds.has(id)) {
        window.clearTimeout(timerId);
        timers.delete(id);
      }
    });
  }, [items, remove]);

  useEffect(() => {
    const timers = timersRef.current;
    return () => {
      timers.forEach((timerId) => window.clearTimeout(timerId));
      timers.clear();
    };
  }, []);

  return (
    <div className="ui-toaster">
      {items.map((item) => (
        <div key={item.id} className={`ui-toast ui-toast--${item.variant}`}>
          {item.title}
        </div>
      ))}
    </div>
  );
};
