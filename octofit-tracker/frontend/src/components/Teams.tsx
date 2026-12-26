import { CapabilityCard } from './CapabilityCard.js';
export default function Teams() {
  return (
    <CapabilityCard
      title="Teams"
      description="Manage teams and members."
      path="/api/teams"
      dataKey="teams"
      emptyText="No teams available."
      renderItem={(team) => <span>{String(team.name)}{team.mascot ? ` - ${String(team.mascot)}` : ''}</span>}
    />
  );
}
