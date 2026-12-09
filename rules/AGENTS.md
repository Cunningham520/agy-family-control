# Family Quota Rule (家庭配额规则)

- Before heavy `/swarm` (`n>=3`), `run_workflow`, or `/goal` in a shared family group, call read-only `mcp_agy-family-control_fc_quota_status` or `mcp_agy-family-control_fc_budget_preflight` and report 5h/weekly quota & peer leases.
- Never auto-downgrade models without user consent; advise only.
- 家庭共享池启动重并发或长任务前，先只读查询余量告知用户，严禁擅自降档模型。
