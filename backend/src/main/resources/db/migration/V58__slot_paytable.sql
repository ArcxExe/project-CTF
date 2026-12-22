-- Keep the existing distribution, limits and already settled draws intact.
UPDATE slot_config SET rules = rules || '{"table":{
  "payouts":{"CHERRY":[2,3,6],"LEMON":[2,4,8],"PLUM":[2,5,10],"ORANGE":[3,6,12],
             "GRAPES":[3,7,14],"MELON":[4,8,20],"STAR":[5,12,30],"SEVEN":[7,20,50]},
  "bonuses":{"FRUITS":5,"BASKET":8,"STARS":10,"ORCHARD":40,"SEVENS":100},
  "factors":{"CHERRY":[100,100,100],"LEMON":[100,100,100],"PLUM":[100,100,100],"ORANGE":[100,100,100],
             "GRAPES":[100,100,100],"MELON":[100,100,100],"STAR":[100,100,100],"SEVEN":[100,100,100]},
  "levels":{"superWin":25,"megaWin":50}
}}'::jsonb, version = version + 1 WHERE id = 1;
