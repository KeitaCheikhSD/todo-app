package com.keita.todo;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.widget.RemoteViews;

import org.json.JSONArray;
import org.json.JSONObject;

import java.time.LocalDate;
import java.time.format.DateTimeFormatter;
import java.time.format.TextStyle;
import java.time.temporal.IsoFields;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.Locale;

/** Widget d'écran d'accueil : tâches du jour (et en retard) + routines restantes. */
public class TodoWidget extends AppWidgetProvider {

    @Override
    public void onUpdate(Context context, AppWidgetManager manager, int[] ids) {
        for (int id : ids) {
            manager.updateAppWidget(id, buildViews(context));
        }
    }

    /** Rafraîchit tous les widgets (appelé quand l'appli passe en arrière-plan). */
    public static void refreshAll(Context context) {
        try {
            AppWidgetManager manager = AppWidgetManager.getInstance(context);
            int[] ids = manager.getAppWidgetIds(new ComponentName(context, TodoWidget.class));
            if (ids == null || ids.length == 0) return;
            RemoteViews views = buildViews(context);
            for (int id : ids) manager.updateAppWidget(id, views);
        } catch (Exception ignored) {
        }
    }

    private static RemoteViews buildViews(Context context) {
        RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.widget_todo);
        LocalDate today = LocalDate.now();
        String todayIso = today.toString();

        List<String[]> tasks = new ArrayList<>(); // {sortKey, line}
        List<String> routines = new ArrayList<>();
        List<String[]> events = new ArrayList<>(); // {sortKey, line}
        int late = 0;

        String duaLine = null; // doua du jour (section Douas)
        try {
            SharedPreferences prefs = context.getSharedPreferences("CapacitorStorage", Context.MODE_PRIVATE);
            String raw = prefs.getString("widget_data", null);
            if (raw != null) {
                JSONObject data = new JSONObject(raw);
                JSONObject dua = data.optJSONObject("dua");
                if (dua != null && !dua.optString("t", "").isEmpty()) duaLine = "🤲 " + dua.optString("t", "") + " : " + dua.optString("l", "");
                JSONArray arr = data.optJSONArray("tasks");
                if (arr != null) {
                    for (int i = 0; i < arr.length(); i++) {
                        JSONObject t = arr.getJSONObject(i);
                        String d = t.optString("d", "");
                        if (d.isEmpty() || d.compareTo(todayIso) > 0) continue;
                        String h = t.optString("h", "");
                        boolean isLate = d.compareTo(todayIso) < 0;
                        if (isLate) late++;
                        String line = (isLate ? "⚠ " : "• ") + t.optString("t", "") + (h.isEmpty() ? "" : "  " + h);
                        tasks.add(new String[]{d + (h.isEmpty() ? "99" : h), line});
                    }
                }
                JSONArray evs = data.optJSONArray("events");
                if (evs != null) {
                    for (int i = 0; i < evs.length(); i++) {
                        JSONObject e = evs.getJSONObject(i);
                        String d = e.optString("d", ""), end = e.optString("e", d), h = e.optString("h", "");
                        if (d.isEmpty() || d.compareTo(todayIso) > 0 || end.compareTo(todayIso) < 0) continue;
                        String time = d.equals(todayIso) && !h.isEmpty() ? h + "  " : "";
                        events.add(new String[]{(h.isEmpty() || !d.equals(todayIso) ? "00:00" : h), "▸ " + time + e.optString("t", "")});
                    }
                }
                JSONArray rs = data.optJSONArray("routines");
                if (rs != null) {
                    int jsDay = today.getDayOfWeek().getValue() % 7; // 0 = dimanche
                    for (int i = 0; i < rs.length(); i++) {
                        JSONObject r = rs.getJSONObject(i);
                        String f = r.optString("f", "daily");
                        String key;
                        if ("weekly".equals(f)) {
                            key = String.format(Locale.US, "%d-W%02d", today.get(IsoFields.WEEK_BASED_YEAR), today.get(IsoFields.WEEK_OF_WEEK_BASED_YEAR));
                        } else if ("monthly".equals(f)) {
                            key = String.format(Locale.US, "%d-%02d", today.getYear(), today.getMonthValue());
                        } else {
                            key = todayIso;
                            JSONArray days = r.optJSONArray("days");
                            boolean active = false;
                            if (days != null) for (int k = 0; k < days.length(); k++) if (days.optInt(k) == jsDay) active = true;
                            if (!active) continue;
                        }
                        boolean done = false;
                        JSONArray log = r.optJSONArray("done");
                        if (log != null) for (int k = 0; k < log.length(); k++) if (key.equals(log.optString(k))) done = true;
                        if (!done) routines.add("↻ " + r.optString("t", ""));
                    }
                }
            }
        } catch (Exception ignored) {
        }

        Collections.sort(tasks, (a, b) -> a[0].compareTo(b[0]));
        Collections.sort(events, (a, b) -> a[0].compareTo(b[0]));
        StringBuilder body = new StringBuilder();
        int shown = 0, max = 8;
        for (String[] e : events) {
            if (shown >= max) break;
            if (body.length() > 0) body.append('\n');
            body.append(e[1]);
            shown++;
        }
        for (String[] t : tasks) {
            if (shown >= max) break;
            if (body.length() > 0) body.append('\n');
            body.append(t[1]);
            shown++;
        }
        for (String r : routines) {
            if (shown >= max) break;
            if (body.length() > 0) body.append('\n');
            body.append(r);
            shown++;
        }
        int total = events.size() + tasks.size() + routines.size();
        if (total > shown) body.append("\n+ ").append(total - shown).append(" autre").append(total - shown > 1 ? "s" : "");
        if (total == 0) body.append("Rien de prévu aujourd'hui ✨");
        if (duaLine != null) body.append("\n\n").append(duaLine);

        String dayName = today.getDayOfWeek().getDisplayName(TextStyle.FULL, Locale.FRENCH);
        String title = dayName.substring(0, 1).toUpperCase(Locale.FRENCH) + dayName.substring(1) + " " + today.format(DateTimeFormatter.ofPattern("d MMM", Locale.FRENCH));
        String sub = (events.isEmpty() ? "" : events.size() + " évén. · ") + tasks.size() + " tâche" + (tasks.size() > 1 ? "s" : "") + (late > 0 ? " (" + late + " en retard)" : "") + " · " + routines.size() + " routine" + (routines.size() > 1 ? "s" : "");

        views.setTextViewText(R.id.widget_title, title);
        views.setTextViewText(R.id.widget_sub, sub);
        views.setTextViewText(R.id.widget_body, body.toString());

        Intent open = new Intent(context, MainActivity.class);
        open.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        PendingIntent pi = PendingIntent.getActivity(context, 0, open, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        views.setOnClickPendingIntent(R.id.widget_root, pi);
        return views;
    }
}
