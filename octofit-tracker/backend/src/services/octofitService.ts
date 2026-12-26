import { Activity, Team, User, Workout } from '../models/index.js';
import mongoose from 'mongoose';

function httpError(status: number, message: string) {
  return Object.assign(new Error(message), { status });
}

function isObjectId(value: unknown): value is string {
  return typeof value === 'string' && mongoose.isValidObjectId(value);
}

export async function listActivities() {
  return Activity.find().lean();
}

export async function createActivity(_input: unknown) {
  const input = _input as Record<string, unknown> | null;
  if (!input) throw httpError(400, 'Activity data is required');

  const { userId, teamId, type, minutes } = input;
  if (!isObjectId(userId) || !isObjectId(teamId)) {
    throw httpError(400, 'A valid userId and teamId are required');
  }
  if (typeof type !== 'string' || !type.trim()) {
    throw httpError(400, 'Activity type is required');
  }
  if (typeof minutes !== 'number' || !Number.isFinite(minutes) || minutes < 1) {
    throw httpError(400, 'Minutes must be a positive number');
  }

  const [user, team] = await Promise.all([
    User.findById(userId).lean(),
    Team.findById(teamId).lean(),
  ]);
  if (!user || !team) throw httpError(404, 'User or team not found');

  return Activity.create({
    user: userId,
    team: teamId,
    type: type.trim(),
    minutes,
    points: minutes,
    occurredAt: new Date(),
  });
}

export async function listTeams() {
  return Team.find().lean();
}

export async function createTeam(_input: unknown) {
  const input = _input as Record<string, unknown> | null;
  if (!input || typeof input.name !== 'string' || !input.name.trim()) {
    throw httpError(400, 'Team name is required');
  }
  if (typeof input.mascot !== 'string' || !input.mascot.trim()) {
    throw httpError(400, 'Team mascot is required');
  }

  const members = Array.isArray(input.members)
    ? input.members.filter((member): member is string => isObjectId(member))
    : [];
  if (Array.isArray(input.members) && members.length !== input.members.length) {
    throw httpError(400, 'Team members must contain valid user IDs');
  }

  const existingMembers = members.length ? await User.find({ _id: { $in: members } }).select('_id').lean() : [];
  if (existingMembers.length !== members.length) {
    throw httpError(404, 'One or more team members were not found');
  }

  const team = await Team.create({
    name: input.name.trim(),
    mascot: input.mascot.trim(),
    members,
  });
  if (members.length) {
    await User.updateMany({ _id: { $in: members } }, { $set: { team: team._id } });
  }
  return team;
}

export async function getLeaderboard() {
  const totals = await Activity.aggregate([
    { $group: { _id: '$team', totalPoints: { $sum: '$points' } } },
  ]);
  const teamIds = totals.map((entry) => entry._id);
  const teams = teamIds.length
    ? await Team.find({ _id: { $in: teamIds } }).lean()
    : [];
  const teamNames = new Map(teams.map((team) => [team._id.toString(), team.name]));
  return totals
    .map((entry) => ({
      teamName: teamNames.get(entry._id.toString()) ?? 'Unknown team',
      totalPoints: entry.totalPoints,
    }))
    .sort((a, b) => b.totalPoints - a.totalPoints || a.teamName.localeCompare(b.teamName))
    .map((entry, index) => ({ ...entry, rank: index + 1 }));
}

export async function suggestWorkouts(_userEmail: string) {
  const email = decodeURIComponent(_userEmail).trim().toLowerCase();
  const user = await User.findOne({ email }).lean();
  if (!user) throw httpError(404, 'User not found');

  const recentActivities = await Activity.find({ user: user._id }).sort({ occurredAt: -1 }).limit(5).lean();
  const recentTypes = recentActivities.map((activity) => activity.type.toLowerCase()).filter(Boolean);
  const goal = typeof user.fitnessGoal === 'string' ? user.fitnessGoal.toLowerCase() : '';
  const focus = recentTypes.includes('run') || recentTypes.includes('cycle') || goal === 'endurance'
    ? 'endurance'
    : goal || (recentTypes[0] === 'strength' ? 'strength' : '');

  const workouts = await Workout.find().lean();
  const matching = workouts.filter((workout) => workout.focus.toLowerCase() === focus);
  const ordered = [...matching, ...workouts.filter((workout) => workout.focus.toLowerCase() !== focus)];
  if (!ordered[0]) return [];

  const recentType = recentTypes[0];
  const reason = focus === 'endurance'
    ? `Recommended for ${recentType ? `${recentType} activity` : 'your endurance goal'}`
    : `Recommended for ${goal || 'your recent activity'}${recentType ? ` and recent ${recentType} activity` : ''}`;

  return [{ ...ordered[0], reason }];
}

export { User };
