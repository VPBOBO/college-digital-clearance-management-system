package com.samplecollege.cdcms;

import android.content.Context;
import android.view.Gravity;
import android.view.View;
import android.widget.LinearLayout;
import android.widget.TextView;

import org.json.JSONArray;
import org.json.JSONObject;

/** Renders a student's unified office and instructor clearance requests with backend-computed completion. */
public final class StudentWorkspaceView {
    private StudentWorkspaceView() {}

    public static void render(Context ctx, LinearLayout container, JSONObject result) {
        container.removeAllViews();
        JSONArray requests = result == null ? null : result.optJSONArray("requests");

        if (requests == null || requests.length() == 0) {
            LinearLayout empty = UiKit.card(ctx);
            empty.addView(UiKit.text(ctx, "No clearance request assigned yet", 16, true, UiKit.TEXT_DARK));
            empty.addView(
                UiKit.text(ctx, "Ask your administrator to assign a clearance template for the current academic period.", 13, false, UiKit.TEXT_MUTED),
                UiKit.spaced(ctx, 0, 6, 0, 0)
            );
            container.addView(empty, UiKit.spaced(ctx, 0, 4, 0, 12));
            return;
        }

        for (int i = 0; i < requests.length(); i++) {
            JSONObject request = requests.optJSONObject(i);
            if (request != null) {
                container.addView(buildRequestCard(ctx, request), UiKit.spaced(ctx, 0, 0, 0, 16));
            }
        }
    }

    private static LinearLayout buildRequestCard(Context ctx, JSONObject request) {
        LinearLayout card = UiKit.card(ctx);

        LinearLayout header = new LinearLayout(ctx);
        header.setOrientation(LinearLayout.HORIZONTAL);
        header.setGravity(Gravity.CENTER_VERTICAL);

        LinearLayout left = new LinearLayout(ctx);
        left.setOrientation(LinearLayout.VERTICAL);
        left.addView(UiKit.text(ctx, "Clearance #" + request.optString("requestId"), 18, true, UiKit.TEXT_DARK));
        String period = UiKit.optText(request, "academicPeriod");
        if (!period.isEmpty()) {
            left.addView(UiKit.text(ctx, period, 12, false, UiKit.TEXT_MUTED), UiKit.spaced(ctx, 0, 2, 0, 0));
        }
        header.addView(left, UiKit.weightSpaced(ctx, 0, 0, 8, 0, 1f));

        JSONObject completion = request.optJSONObject("completion");
        if (completion != null) {
            header.addView(UiKit.statusBadge(ctx, completion.optString("displayLabel", "In Progress")));
        }
        card.addView(header);

        JSONObject student = request.optJSONObject("student");
        if (student != null) {
            String fullName = UiKit.optText(student, "fullName");
            String studentNo = UiKit.optText(student, "studentNumber");
            String prog = UiKit.optText(student, "programCode");
            if (prog.isEmpty()) prog = UiKit.optText(student, "programName");
            String year = UiKit.optText(student, "yearLevel");
            String contact = UiKit.optText(student, "contactNumber");

            StringBuilder info = new StringBuilder();
            if (!fullName.isEmpty()) info.append("Name: ").append(fullName);
            if (!studentNo.isEmpty()) {
                if (info.length() > 0) info.append("\n");
                info.append("ID No.: ").append(studentNo);
            }
            if (!prog.isEmpty() || !year.isEmpty()) {
                if (info.length() > 0) info.append("\n");
                info.append("Course / Year: ").append(prog);
                if (!prog.isEmpty() && !year.isEmpty()) info.append(" · ");
                info.append(year);
            }
            if (!contact.isEmpty()) {
                if (info.length() > 0) info.append("\n");
                info.append("Contact No.: ").append(contact);
            }
            if (info.length() > 0) {
                LinearLayout infoBox = UiKit.callout(ctx, UiKit.BG_SUBTLE, UiKit.BORDER);
                infoBox.addView(UiKit.text(ctx, info.toString(), 12, false, UiKit.TEXT_DARK));
                card.addView(infoBox, UiKit.spaced(ctx, 0, 10, 0, 2));
            }
        }

        if (completion != null) {
            int approved = completion.optInt("mandatoryApproved", 0);
            int total = completion.optInt("mandatoryTotal", 0);
            card.addView(
                UiKit.text(ctx, approved + " of " + total + " mandatory requirements approved", 13, true, UiKit.PRIMARY),
                UiKit.spaced(ctx, 0, 10, 0, 6)
            );
            LinearLayout.LayoutParams barParams = new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT, UiKit.dp(ctx, 8)
            );
            barParams.setMargins(0, 0, 0, UiKit.dp(ctx, 12));
            card.addView(buildProgressBar(ctx, approved, total), barParams);
        }

        JSONArray items = request.optJSONArray("requirements");
        if (items != null) {
            for (int i = 0; i < items.length(); i++) {
                JSONObject item = items.optJSONObject(i);
                if (item == null) continue;
                card.addView(UiKit.divider(ctx), new LinearLayout.LayoutParams(
                    LinearLayout.LayoutParams.MATCH_PARENT, UiKit.dp(ctx, 1)
                ));
                card.addView(buildRequirementRow(ctx, item), UiKit.spaced(ctx, 0, 12, 0, 12));
            }
        }

        return card;
    }

    private static View buildProgressBar(Context ctx, int approved, int total) {
        LinearLayout track = new LinearLayout(ctx);
        track.setOrientation(LinearLayout.HORIZONTAL);
        track.setBackground(UiKit.roundedBg(ctx, UiKit.BG_SUBTLE, 0, 6));
        track.setLayoutParams(new LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.MATCH_PARENT, UiKit.dp(ctx, 8)
        ));

        float ratio = total > 0 ? Math.min(1f, (float) approved / (float) total) : 0f;
        if (ratio > 0f) {
            View fill = new View(ctx);
            fill.setBackground(UiKit.roundedBg(ctx, ratio >= 1f ? UiKit.APPROVE : UiKit.PRIMARY, 0, 6));
            track.addView(fill, new LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.MATCH_PARENT, ratio));
        }
        if (ratio < 1f) {
            View rest = new View(ctx);
            track.addView(rest, new LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.MATCH_PARENT, 1f - ratio));
        }
        return track;
    }

    private static LinearLayout buildRequirementRow(Context ctx, JSONObject item) {
        LinearLayout row = new LinearLayout(ctx);
        row.setOrientation(LinearLayout.VERTICAL);

        LinearLayout top = new LinearLayout(ctx);
        top.setOrientation(LinearLayout.HORIZONTAL);
        top.setGravity(Gravity.CENTER_VERTICAL);

        String status = UiKit.optText(item, "status");
        String instructions = UiKit.optText(item, "instructions");
        boolean needsStamp = instructions.toLowerCase(java.util.Locale.US).contains("stamp");
        boolean isApproved = "Approved".equalsIgnoreCase(status);
        String signMode = needsStamp ? "Signature & Stamp" : "Signature";
        String badgeLabel = (isApproved && needsStamp) ? "Cleared & Stamped" : status;

        TextView name = UiKit.text(ctx, UiKit.optText(item, "requirementName"), 15, true, UiKit.TEXT_DARK);
        top.addView(name, UiKit.weightSpaced(ctx, 0, 0, 8, 0, 1f));
        top.addView(UiKit.statusBadge(ctx, badgeLabel));
        row.addView(top);

        String responsibilityType = UiKit.optText(item, "responsibilityType");
        boolean isInstructor = "INSTRUCTOR".equalsIgnoreCase(responsibilityType);
        String code = UiKit.optText(item, "requirementCode");
        String party = UiKit.optText(item, "responsibleParty");
        String kind = item.optBoolean("isMandatory", true) ? "Mandatory" : "Optional";

        LinearLayout metaRow = new LinearLayout(ctx);
        metaRow.setOrientation(LinearLayout.HORIZONTAL);
        metaRow.setGravity(Gravity.CENTER_VERTICAL);
        metaRow.addView(
            UiKit.badge(
                ctx,
                isInstructor ? "INSTRUCTOR" : "OFFICE",
                UiKit.PRIMARY,
                UiKit.PRIMARY_SOFT
            ),
            UiKit.wrapSpaced(ctx, 0, 0, 8, 0)
        );
        StringBuilder meta = new StringBuilder();
        if (!code.isEmpty()) meta.append(code);
        if (!party.isEmpty()) {
            if (meta.length() > 0) meta.append(" · ");
            meta.append(party);
        }
        meta.append(" · ").append(kind);
        metaRow.addView(
            UiKit.text(ctx, meta.toString(), 12, false, UiKit.TEXT_MUTED),
            UiKit.weightSpaced(ctx, 0, 0, 0, 0, 1f)
        );
        row.addView(metaRow, UiKit.spaced(ctx, 0, 6, 0, 0));

        String decidedAt = UiKit.optText(item, "decidedAt");
        String decidedDate = decidedAt.length() >= 10 ? decidedAt.substring(0, 10) : decidedAt;
        StringBuilder signoff = new StringBuilder();
        signoff.append(isApproved ? "Signed (" + signMode + ")" : "Sign-off: " + signMode);
        if (!decidedDate.isEmpty()) {
            signoff.append(" · ").append(decidedDate);
        }
        row.addView(
            UiKit.text(ctx, signoff.toString(), 12, false, isApproved ? UiKit.APPROVE : UiKit.TEXT_MUTED),
            UiKit.spaced(ctx, 0, 4, 0, 0)
        );
        if (!instructions.isEmpty()) {
            LinearLayout box = UiKit.callout(ctx, UiKit.BG_SUBTLE, UiKit.BORDER);
            box.addView(UiKit.text(ctx, "Instructions: " + instructions, 12, false, UiKit.TEXT_DARK));
            row.addView(box, UiKit.spaced(ctx, 0, 8, 0, 0));
        }

        String remark = UiKit.optText(item, "remark");
        if (!remark.isEmpty()) {
            boolean rejected = "Rejected".equalsIgnoreCase(UiKit.optText(item, "status"));
            LinearLayout box = UiKit.callout(
                ctx,
                rejected ? UiKit.REJECT_BG : UiKit.BG_SUBTLE,
                rejected ? 0xFFF1C6C6 : UiKit.BORDER
            );
            box.addView(UiKit.text(ctx, "Remark: " + remark, 12, false, rejected ? UiKit.REJECT : UiKit.TEXT_DARK));
            row.addView(box, UiKit.spaced(ctx, 0, 6, 0, 0));
        }

        return row;
    }
}
