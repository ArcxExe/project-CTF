-- Remove redundant parent flow links when specific groups of that flow are already targeted.
DELETE FROM competition_flows cf
WHERE EXISTS (
    SELECT 1
    FROM competition_groups cg
    JOIN academic_groups g ON g.id = cg.group_id
    WHERE cg.competition_id = cf.competition_id
      AND g.flow_id = cf.flow_id
);

DELETE FROM test_flows tf
WHERE EXISTS (
    SELECT 1
    FROM test_groups tg
    JOIN academic_groups g ON g.id = tg.group_id
    WHERE tg.test_id = tf.test_id
      AND g.flow_id = tf.flow_id
);
