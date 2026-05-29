-- Enable Realtime for all core tables
alter publication supabase_realtime add table projects;
alter publication supabase_realtime add table agents;
alter publication supabase_realtime add table missions;
alter publication supabase_realtime add table tasks;
alter publication supabase_realtime add table agent_runs;
alter publication supabase_realtime add table logs;
alter publication supabase_realtime add table agent_messages;
alter publication supabase_realtime add table approvals;
alter publication supabase_realtime add table artifacts;
alter publication supabase_realtime add table memories;
alter publication supabase_realtime add table context_packs;
alter publication supabase_realtime add table graph_nodes;
alter publication supabase_realtime add table graph_edges;
alter publication supabase_realtime add table usage_events;
alter publication supabase_realtime add table settings;
