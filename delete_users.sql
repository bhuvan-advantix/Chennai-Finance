DELETE FROM "User"
WHERE
    role = 'AGENT'
    AND username IN (
        'Test',
        'Bhuvan',
        'test',
        'bhuvan'
    );