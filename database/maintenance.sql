-- Install as an owner only after pg_cron is available. The erasure schedule is separately opt-in.
select cron.schedule('kalya-transient','* * * * *','select kalya.cleanup_transient()');
-- Supply both psql variables only after the retention policy has been approved.
\if :{?wait_days}
\if :{?retain_days}
select cron.schedule('kalya-erasure','15 2 * * *',
 format('select kalya.purge_due(%s,%s)', :'wait_days'::integer, :'retain_days'::integer));
\endif
\endif
