# MoveSave AI Coach — Flutter Integration Guide

Backend base URL: your API host (e.g. Elastic Beanstalk / Render).

## API Endpoints

| Method | Path | Auth | Description |
|--------|------|------|-------------|
| `GET` | `/ai/coach/dashboard` | Bearer | Full coach screen payload (cached insights + live analytics) |
| `POST` | `/ai/coach/refresh` | Bearer | Force regenerate (`{ "force": true }` optional) |

Insights are also generated automatically after `POST /activities/complete` or `/track`.

## Dashboard Response Shape

```json
{
  "sections": {
    "dailyInsights": ["..."],
    "weeklySummary": {
      "stats": [{ "label": "Distance", "value": "24.3 km" }],
      "narrative": "..."
    },
    "coachingRecommendations": ["..."],
    "streakAnalysis": ["..."],
    "ecoIntelligence": ["..."],
    "smartWorkoutRecommendations": ["..."],
    "behaviorAnalysis": ["..."]
  },
  "analytics": { "weeklyDistanceKm": 24.3, "streakDays": 6, ... },
  "generatedAt": "2026-05-25T10:00:00.000Z",
  "expiresAt": "2026-05-25T22:00:00.000Z",
  "source": "gemini",
  "cached": true,
  "postWorkoutInsight": {
    "headline": "...",
    "insight": "...",
    "ecoNote": "...",
    "generatedAt": "..."
  },
  "geminiEnabled": true
}
```

## Home Screen — AI Coach Button (next to notifications)

```dart
// lib/widgets/ai_coach_orb_button.dart
import 'package:flutter/material.dart';
import 'package:flutter_animate/flutter_animate.dart';

class AiCoachOrbButton extends StatelessWidget {
  const AiCoachOrbButton({super.key, required this.onTap});

  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    return Hero(
      tag: 'ai-coach-hero',
      child: Material(
        color: Colors.transparent,
        child: InkWell(
          customBorder: const CircleBorder(),
          onTap: onTap,
          child: Container(
            width: 44,
            height: 44,
            decoration: BoxDecoration(
              shape: BoxShape.circle,
              gradient: const LinearGradient(
                colors: [Color(0xFF2DD4BF), Color(0xFF14B8A6), Color(0xFF0D9488)],
              ),
              boxShadow: [
                BoxShadow(
                  color: const Color(0xFF2DD4BF).withOpacity(0.45),
                  blurRadius: 16,
                  spreadRadius: 1,
                ),
              ],
            ),
            child: const Icon(Icons.auto_awesome, color: Colors.white, size: 22),
          )
              .animate(onPlay: (c) => c.repeat(reverse: true))
              .scale(
                begin: const Offset(0.96, 0.96),
                end: const Offset(1.04, 1.04),
                duration: 1800.ms,
                curve: Curves.easeInOut,
              )
              .shimmer(duration: 2400.ms, color: Colors.white24),
        ),
      ),
    );
  }
}
```

In `AppBar.actions`:

```dart
actions: [
  AiCoachOrbButton(
    onTap: () => Navigator.push(
      context,
      PageRouteBuilder(
        transitionDuration: const Duration(milliseconds: 450),
        pageBuilder: (_, __, ___) => const AiCoachScreen(),
        transitionsBuilder: (_, anim, __, child) {
          return FadeTransition(
            opacity: anim,
            child: ScaleTransition(
              scale: Tween(begin: 0.92, end: 1.0).animate(
                CurvedAnimation(parent: anim, curve: Curves.easeOutCubic),
              ),
              child: child,
            ),
          );
        },
      ),
    ),
  ),
  const NotificationBellButton(),
],
```

## Service Layer

```dart
class AiCoachService {
  AiCoachService(this._api);
  final ApiClient _api;

  Future<CoachDashboard> getDashboard() async {
    final res = await _api.get('/ai/coach/dashboard');
    return CoachDashboard.fromJson(res.data);
  }

  Future<CoachDashboard> refresh({bool force = false}) async {
    final res = await _api.post('/ai/coach/refresh', data: {'force': force});
    return CoachDashboard.fromJson(res.data);
  }
}
```

Cache locally with `shared_preferences` or Hive using `expiresAt` to avoid extra calls when opening the screen.

## Screen Sections Mapping

| UI section | Data source |
|------------|-------------|
| Daily AI Insight Card | `sections.dailyInsights` — rotate with `PageView` + `AnimatedSwitcher` |
| Weekly AI Summary | `sections.weeklySummary` + `analytics` counters |
| Coaching Recommendations | `sections.coachingRecommendations` |
| Streak & Consistency | `sections.streakAnalysis` + `analytics.streakDays` |
| Eco & Money | `sections.ecoIntelligence` + `analytics.monthlyMoneySaved` |
| Smart Workout | `sections.smartWorkoutRecommendations` |
| Behavior Analysis | `sections.behaviorAnalysis` |
| Post-workout banner | `postWorkoutInsight` (if non-null) |

## UX Packages

```yaml
dependencies:
  flutter_animate: ^4.5.0
  lottie: ^3.1.0
```

- Typing reveal: `Text` + `flutter_animate` `.fadeIn().slideY()` per line
- Counters: `TweenAnimationBuilder` on stat values from `weeklySummary.stats`
- Pull-to-refresh → `POST /ai/coach/refresh` with `force: true` (respect 5 min server cooldown unless forced)

## Environment (Backend)

Set on Elastic Beanstalk / Render:

```
GEMINI_API_KEY=<Google AI Studio key>
GEMINI_MODEL=gemini-1.5-flash
```

Without `GEMINI_API_KEY`, the API still returns **data-driven fallback** insights (not generic quotes).

## Cost Control

- Gemini runs on: first dashboard open, manual refresh, post-workout (if no insight for that activity), dashboard stale > 6h after workout
- Cached **12 hours** per user for full dashboard
- Do not poll in a timer — load on screen open and after workout complete
