package com.samplecollege.cdcms;

import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.widget.Button;
import android.widget.EditText;
import android.widget.LinearLayout;
import android.widget.Toast;

import org.json.JSONArray;
import org.json.JSONObject;

import java.net.URI;

/**
 * Mobile overview for System Administrators: live system counts, recent audit events,
 * and one-tap handoff to the responsive Web Portal for full catalog and user CRUD.
 */
public final class AdminOverviewView {
    private AdminOverviewView() {}

    public static void render(Context ctx, LinearLayout container, JSONObject summary, String apiBaseUrl) {
        container.removeAllViews();

        JSONArray users = summary == null ? null : summary.optJSONArray("users");
        JSONArray requests = summary == null ? null : summary.optJSONArray("clearanceRequests");
        JSONArray audits = summary == null ? null : summary.optJSONArray("auditEvents");

        int userCount = users == null ? 0 : users.length();
        int activeUsers = 0;
        if (users != null) {
            for (int i = 0; i < users.length(); i++) {
                JSONObject u = users.optJSONObject(i);
                if (u != null && u.optBoolean("is_active", u.optBoolean("isActive", true))) {
                    activeUsers++;
                }
            }
        }
        int requestCount = requests == null ? 0 : requests.length();
        int auditCount = audits == null ? 0 : audits.length();

        // Metrics row
        LinearLayout row = new LinearLayout(ctx);
        row.setOrientation(LinearLayout.HORIZONTAL);
        row.addView(statCard(ctx, String.valueOf(userCount), "Accounts (" + activeUsers + " active)"), UiKit.weightSpaced(ctx, 0, 0, 6, 0, 1f));
        row.addView(statCard(ctx, String.valueOf(requestCount), "Clearance requests"), UiKit.weightSpaced(ctx, 6, 0, 0, 0, 1f));
        container.addView(row, UiKit.spaced(ctx, 0, 0, 0, 12));

        // Web portal handoff card
        LinearLayout portalCard = UiKit.card(ctx);
        portalCard.addView(UiKit.text(ctx, "Full Admin Portal", 16, true, UiKit.TEXT_DARK));
        portalCard.addView(
            UiKit.text(ctx, "Use the web portal in your mobile or desktop browser to manage catalogs, templates, users, and assignments.", 13, false, UiKit.TEXT_MUTED),
            UiKit.spaced(ctx, 0, 4, 0, 10)
        );
        EditText webUrlInput = UiKit.input(ctx, "http://localhost:5173", false);
        webUrlInput.setText(deriveWebUrl(apiBaseUrl));
        portalCard.addView(webUrlInput, UiKit.spaced(ctx, 0, 0, 0, 10));

        Button openBtn = UiKit.button(ctx, "Open Web Portal in Browser", UiKit.PRIMARY, 0xFFFFFFFF);
        openBtn.setOnClickListener(v -> {
            String target = webUrlInput.getText().toString().trim();
            if (target.isEmpty()) return;
            try {
                ctx.startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(target)));
            } catch (Exception e) {
                Toast.makeText(ctx, "Could not open browser for URL.", Toast.LENGTH_SHORT).show();
            }
        });
        portalCard.addView(openBtn);
        container.addView(portalCard, UiKit.spaced(ctx, 0, 0, 0, 14));

        // Recent audit log card
        LinearLayout auditCard = UiKit.card(ctx);
        auditCard.addView(UiKit.text(ctx, "Recent audit activity (" + auditCount + ")", 16, true, UiKit.TEXT_DARK));
        if (audits == null || audits.length() == 0) {
            auditCard.addView(
                UiKit.text(ctx, "No admin audit events recorded yet.", 13, false, UiKit.TEXT_MUTED),
                UiKit.spaced(ctx, 0, 8, 0, 0)
            );
        } else {
            int limit = Math.min(8, audits.length());
            for (int i = 0; i < limit; i++) {
                JSONObject ev = audits.optJSONObject(i);
                if (ev == null) continue;
                auditCard.addView(UiKit.divider(ctx), UiKit.spaced(ctx, 0, 10, 0, 10));
                String action = UiKit.optText(ev, "action_type", "action", "event_type");
                String target = UiKit.optText(ev, "target_type", "entity_type", "resource_type");
                String actor = UiKit.optText(ev, "actor_username", "actor_display_name");
                String headline = action.isEmpty() ? "Admin event" : action + (target.isEmpty() ? "" : " · " + target);
                auditCard.addView(UiKit.text(ctx, headline, 13, true, UiKit.TEXT_DARK));
                String detail = (actor.isEmpty() ? "" : "By " + actor + " · ") + UiKit.optText(ev, "created_at");
                if (!detail.isEmpty()) {
                    auditCard.addView(UiKit.text(ctx, detail, 11, false, UiKit.TEXT_MUTED), UiKit.spaced(ctx, 0, 2, 0, 0));
                }
            }
        }
        container.addView(auditCard, UiKit.spaced(ctx, 0, 0, 0, 12));
    }

    private static LinearLayout statCard(Context ctx, String value, String label) {
        LinearLayout card = UiKit.card(ctx);
        card.addView(UiKit.text(ctx, value, 24, true, UiKit.PRIMARY));
        card.addView(UiKit.text(ctx, label, 12, false, UiKit.TEXT_MUTED), UiKit.spaced(ctx, 0, 2, 0, 0));
        return card;
    }

    private static String deriveWebUrl(String apiBaseUrl) {
        try {
            URI uri = new URI(apiBaseUrl);
            String host = uri.getHost();
            if (host != null && !host.isEmpty()) {
                return (uri.getScheme() == null ? "http" : uri.getScheme()) + "://" + host + ":5173";
            }
        } catch (Exception ignored) {
        }
        return "http://localhost:5173";
    }
}
