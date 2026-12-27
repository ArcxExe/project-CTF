import { Shield } from "lucide-react";
import { useSeasonalStore } from "@/features/seasonal/model/seasonalStore";
import { cn } from "@/shared/lib/cn";

interface SeasonalBrandIconProps {
  className?: string;
}

export const SeasonalBrandIcon = ({ className }: SeasonalBrandIconProps) => {
  const activeSeason = useSeasonalStore((state) => state.activeSeason);
  const showSantaHat = activeSeason === "winter";

  return (
    <span
      className={cn(
        "relative inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-sm bg-primary text-primary-foreground",
        className,
      )}
    >
      <Shield className="h-4 w-4" aria-hidden="true" />
      {showSantaHat && (
        <svg
          data-testid="winter-santa-hat"
          aria-hidden="true"
          viewBox="0 0 28 24"
          fill="none"
          className="pointer-events-none absolute -right-2 -top-2.5 h-[19px] w-[22px] rotate-[16deg] select-none drop-shadow-sm"
        >
          {/* Hat body */}
          <path
            d="M4 16.5C5.2 9.4 10.6 4.2 16.8 3.6C19.6 3.3 22 4.6 23.6 7.4C22.4 7.8 20.6 8.3 19.2 9.8C17.8 11.4 18.6 14 20.6 16.5H4Z"
            fill="#DC2626"
          />
          {/* Subtle shadow fold */}
          <path
            d="M15.8 3.8C18.6 3.6 21.1 5 22.8 7.5C20.2 7.8 18.3 9.2 17.5 11.4C16.8 8.3 16.4 5.7 15.8 3.8Z"
            fill="#B91C1C"
            fillOpacity="0.65"
          />
          {/* Pom-pom */}
          <circle cx="23.5" cy="9" r="3" fill="#F8FAFC" stroke="#CBD5E1" strokeWidth="0.9" />
          {/* Fluffy white brim */}
          <rect
            x="2.2"
            y="14.6"
            width="19.6"
            height="5.2"
            rx="2.6"
            fill="#F8FAFC"
            stroke="#CBD5E1"
            strokeWidth="0.9"
          />
        </svg>
      )}
    </span>
  );
};
