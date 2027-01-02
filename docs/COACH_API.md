# Coach bot API

`POST /api/coach/bot` with `Authorization: Bearer <pdk_ key>` and `Content-Type: application/json`.

Food actions (`list`, `edit`, `remove`) are unchanged. Workout actions are below.

## Log a workout

Backward compatible fields: `type`, `duration_min` (or `duration`), `distance_km` (or `distance`), `notes`, optional `date` (`YYYY-MM-DD`, Halifax; omit for today).

`type` is `run`, `gym`, `crossfit`, `walk`, or `hyrox`. `strength` is accepted as `gym`.

Optional `exercises` stores structured strength work on `training_sessions.exercises`. Each item is either:

```json
{ "name": "Deadlift", "sets": [{ "reps": 5, "weight_lb": 225, "notes": "optional" }], "notes": "optional", "muscle_groups": ["hamstrings", "glutes"] }
```

or the shorthand:

```json
{ "name": "Deadlift", "sets_count": 5, "reps": 5, "weight_lb": 225 }
```

`weight_lb` `0` means bodyweight. `reps` and `sets_count` are integers. Invalid payloads return HTTP 400 with a clear `error`.

Each stored exercise gets a resolved `muscle_groups` array of `{ "group", "role" }` with `primary` and `secondary`. Unknown names map to `other` and are listed in `unknown_exercises` so the coach can resend with `muscle_groups`.

If `exercises` is sent and that date already has a Google Health gym/strength session, the exercises and coach notes attach to that synced row (duration and heart rate stay). Send `attach_to_session_id` to force a specific row.

### Example: 5-min EMOM strength session

Each lift is a 5-minute EMOM: 5 sets of 5, except GHD sit-ups at 5 sets of 10 bodyweight.

```json
{
  "action": "log_workout",
  "type": "gym",
  "duration_min": 25,
  "distance_km": null,
  "date": "2027-01-02",
  "notes": "Open gym, 5-min EMOM per lift, 5 reps each minute, 5 of 5 minutes, rest between lifts.",
  "exercises": [
    { "name": "Deadlift", "sets_count": 5, "reps": 5, "weight_lb": 225, "notes": "5-min EMOM" },
    { "name": "Bench press", "sets_count": 5, "reps": 5, "weight_lb": 155, "notes": "5-min EMOM" },
    { "name": "Back squat", "sets_count": 5, "reps": 5, "weight_lb": 185, "notes": "5-min EMOM" },
    { "name": "Shoulder press", "sets_count": 5, "reps": 5, "weight_lb": 95, "notes": "5-min EMOM" },
    { "name": "GHD sit-ups", "sets_count": 5, "reps": 10, "weight_lb": 0, "notes": "5-min EMOM, bodyweight" }
  ]
}
```

The same session with explicit sets:

```json
{
  "action": "log_workout",
  "type": "gym",
  "duration_min": 25,
  "date": "2027-01-02",
  "notes": "Open gym, 5-min EMOM per lift, 5 reps each minute, 5 of 5 minutes, rest between lifts.",
  "exercises": [
    {
      "name": "Deadlift",
      "notes": "5-min EMOM",
      "sets": [
        { "reps": 5, "weight_lb": 225 },
        { "reps": 5, "weight_lb": 225 },
        { "reps": 5, "weight_lb": 225 },
        { "reps": 5, "weight_lb": 225 },
        { "reps": 5, "weight_lb": 225 }
      ]
    },
    {
      "name": "Bench press",
      "notes": "5-min EMOM",
      "sets": [
        { "reps": 5, "weight_lb": 155 },
        { "reps": 5, "weight_lb": 155 },
        { "reps": 5, "weight_lb": 155 },
        { "reps": 5, "weight_lb": 155 },
        { "reps": 5, "weight_lb": 155 }
      ]
    },
    {
      "name": "Back squat",
      "notes": "5-min EMOM",
      "sets": [
        { "reps": 5, "weight_lb": 185 },
        { "reps": 5, "weight_lb": 185 },
        { "reps": 5, "weight_lb": 185 },
        { "reps": 5, "weight_lb": 185 },
        { "reps": 5, "weight_lb": 185 }
      ]
    },
    {
      "name": "Shoulder press",
      "notes": "5-min EMOM",
      "sets": [
        { "reps": 5, "weight_lb": 95 },
        { "reps": 5, "weight_lb": 95 },
        { "reps": 5, "weight_lb": 95 },
        { "reps": 5, "weight_lb": 95 },
        { "reps": 5, "weight_lb": 95 }
      ]
    },
    {
      "name": "GHD sit-ups",
      "notes": "5-min EMOM, bodyweight",
      "sets": [
        { "reps": 10, "weight_lb": 0 },
        { "reps": 10, "weight_lb": 0 },
        { "reps": 10, "weight_lb": 0 },
        { "reps": 10, "weight_lb": 0 },
        { "reps": 10, "weight_lb": 0 }
      ]
    }
  ]
}
```

## List workouts

```json
{ "action": "list_workouts", "date": "2027-01-02" }
```

`{ "action": "list", "kind": "workouts", "date": "2027-01-02" }` does the same. Removed rows are left out. Each session includes `id`, which `merge_workouts` needs.

## Merge a coach session into a synced session

Copies `exercises` and coach notes onto the synced row, then sets `removed_at` on the coach row. The coach row is not deleted.

```json
{
  "action": "merge_workouts",
  "coach_session_id": "24009f76-7df9-4897-99e8-01e789c757d7",
  "synced_session_id": "3e7ab70e-25e3-4c28-ac1b-767055cabc0e"
}
```

Apply `supabase/migrations/20270102_training_sessions_soft_remove.sql` before using merge or soft-remove. Google Health sync never overwrites `exercises`, `notes`, or `coach_notes` on an existing row.
