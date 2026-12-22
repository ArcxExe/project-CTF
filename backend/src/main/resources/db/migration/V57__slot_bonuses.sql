-- Shares of winning spins, in basis points. Keep each installation's original limits and overall chance.
UPDATE slot_config
SET rules = rules || '{"bonusRates":{"FRUITS":100,"BASKET":50,"STARS":20,"ORCHARD":2,"SEVENS":1}}'::jsonb,
    version = version + 1
WHERE id = 1;
