package com.samplecollege.cdcms;

import android.app.AlertDialog;
import android.content.Context;
import android.graphics.Color;
import android.content.Intent;
import android.print.PrintAttributes;
import android.print.PrintManager;
import android.text.TextUtils;
import android.util.Base64;
import java.nio.charset.StandardCharsets;
import android.view.Gravity;
import android.view.View;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.HorizontalScrollView;
import android.widget.LinearLayout;
import android.widget.TextView;
import android.widget.Toast;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.Locale;

/** Renders a student's unified office and instructor clearance requests with grouped sections and instant filtering. */
public final class StudentWorkspaceView {
    private static WebView activePrintWebView;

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

        // Request header + overall badge
        LinearLayout header = new LinearLayout(ctx);
        header.setOrientation(LinearLayout.HORIZONTAL);
        header.setGravity(Gravity.CENTER_VERTICAL);

        LinearLayout left = new LinearLayout(ctx);
        left.setOrientation(LinearLayout.VERTICAL);
        left.addView(UiKit.text(ctx, "Clearance #" + request.optString("requestId"), 17, true, UiKit.TEXT_DARK));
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

        // Compact 2-line student identity strip
        JSONObject student = request.optJSONObject("student");
        if (student != null) {
            String fullName = UiKit.optText(student, "fullName");
            String studentNo = UiKit.optText(student, "studentNumber");
            String prog = UiKit.optText(student, "programCode");
            if (prog.isEmpty()) prog = UiKit.optText(student, "programName");
            String year = UiKit.optText(student, "yearLevel");
            String contact = UiKit.optText(student, "contactNumber");

            StringBuilder line1 = new StringBuilder();
            if (!fullName.isEmpty()) line1.append(fullName);
            if (!studentNo.isEmpty()) {
                if (line1.length() > 0) line1.append(" · ");
                line1.append(studentNo);
            }
            StringBuilder line2 = new StringBuilder();
            if (!prog.isEmpty()) line2.append(prog);
            if (!year.isEmpty()) {
                if (line2.length() > 0) line2.append(" · ");
                line2.append(year);
            }
            if (!contact.isEmpty()) {
                if (line2.length() > 0) line2.append(" · ");
                line2.append(contact);
            }

            if (line1.length() > 0 || line2.length() > 0) {
                LinearLayout infoBox = UiKit.callout(ctx, UiKit.BG_SUBTLE, UiKit.BORDER);
                if (line1.length() > 0) {
                    infoBox.addView(UiKit.text(ctx, line1.toString(), 13, true, UiKit.TEXT_DARK));
                }
                if (line2.length() > 0) {
                    infoBox.addView(UiKit.text(ctx, line2.toString(), 12, false, UiKit.TEXT_MUTED), UiKit.spaced(ctx, 0, 2, 0, 0));
                }
                card.addView(infoBox, UiKit.spaced(ctx, 0, 10, 0, 0));
            }
        }

        // Progress summary & bar
        LinearLayout alertBox = null;
        if (completion != null) {
            int approved = completion.optInt("mandatoryApproved", 0);
            int total = completion.optInt("mandatoryTotal", 0);
            card.addView(
                UiKit.text(ctx, approved + " of " + total + " mandatory requirements cleared", 13, true, approved >= total && total > 0 ? UiKit.APPROVE : UiKit.PRIMARY),
                UiKit.spaced(ctx, 0, 10, 0, 6)
            );
            LinearLayout.LayoutParams barParams = new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT, UiKit.dp(ctx, 8)
            );
            barParams.setMargins(0, 0, 0, UiKit.dp(ctx, 10));
            card.addView(buildProgressBar(ctx, approved, total), barParams);

            int rejectedCount = completion.optInt("mandatoryRejected", 0);
            if (rejectedCount > 0) {
                alertBox = UiKit.callout(ctx, UiKit.REJECT_BG, 0xFFF1C6C6);
                alertBox.addView(UiKit.text(ctx, "Action Required (" + rejectedCount + (rejectedCount == 1 ? " item)" : " items)"), 13, true, UiKit.REJECT));
                alertBox.addView(
                    UiKit.text(ctx, "Tap here to view Action Required items and see what to settle.", 12, false, UiKit.TEXT_DARK),
                    UiKit.spaced(ctx, 0, 2, 0, 0)
                );
                card.addView(alertBox, UiKit.spaced(ctx, 0, 0, 0, 10));
            }
        }

        // Slip actions (QR Pass first for quick counter scanning)
        JSONObject verificationObj = request.optJSONObject("verification");
        String qrSvgStr = verificationObj == null ? "" : UiKit.optText(verificationObj, "qrSvg");
        boolean hasQr = qrSvgStr.trim().startsWith("<svg") && qrSvgStr.contains("</svg>");
        if (hasQr) {
            Button qrBtn = UiKit.button(ctx, "Show QR Pass", UiKit.PRIMARY, 0xFFFFFFFF);
            qrBtn.setOnClickListener(v -> showQrPassDialog(ctx, request));
            card.addView(qrBtn, UiKit.spaced(ctx, 0, 0, 0, 8));
        }
        LinearLayout actionRow = new LinearLayout(ctx);
        actionRow.setOrientation(LinearLayout.HORIZONTAL);
        Button printBtn = UiKit.button(ctx, "Print / PDF", hasQr ? UiKit.BG_CARD : UiKit.PRIMARY, hasQr ? UiKit.TEXT_DARK : 0xFFFFFFFF);
        Button shareBtn = UiKit.button(ctx, "Share Slip", UiKit.BG_CARD, UiKit.TEXT_DARK);
        printBtn.setOnClickListener(v -> printClearanceSlip(ctx, request));
        shareBtn.setOnClickListener(v -> shareClearanceSlip(ctx, request));
        actionRow.addView(printBtn, UiKit.weightSpaced(ctx, 0, 0, 6, 0, 1f));
        actionRow.addView(shareBtn, UiKit.weightSpaced(ctx, 6, 0, 0, 0, 1f));
        card.addView(actionRow, UiKit.spaced(ctx, 0, 0, 0, 12));

        // Collect items and compute filter counts
        List<JSONObject> allItems = new ArrayList<>();
        int pendingCount = 0;
        int actionCount = 0;
        int clearedCount = 0;
        JSONArray rawItems = request.optJSONArray("requirements");
        if (rawItems != null) {
            for (int i = 0; i < rawItems.length(); i++) {
                JSONObject item = rawItems.optJSONObject(i);
                if (item == null) continue;
                allItems.add(item);
                String st = UiKit.optText(item, "status");
                if ("Approved".equalsIgnoreCase(st)) clearedCount++;
                else if ("Rejected".equalsIgnoreCase(st)) actionCount++;
                else pendingCount++;
            }
        }

        final String[] filterKeys = { "All", "Pending", "Rejected", "Approved" };
        final String[] filterLabels = {
            "All (" + allItems.size() + ")",
            "Pending (" + pendingCount + ")",
            "Action Required (" + actionCount + ")",
            "Cleared (" + clearedCount + ")"
        };
        final String[] selectedFilter = { "All" };

        HorizontalScrollView filterScroll = new HorizontalScrollView(ctx);
        filterScroll.setHorizontalScrollBarEnabled(false);
        LinearLayout filterRow = new LinearLayout(ctx);
        filterRow.setOrientation(LinearLayout.HORIZONTAL);
        filterScroll.addView(filterRow);
        card.addView(filterScroll, UiKit.spaced(ctx, 0, 0, 0, 10));

        LinearLayout listHolder = new LinearLayout(ctx);
        listHolder.setOrientation(LinearLayout.VERTICAL);
        card.addView(listHolder);

        final Runnable[] renderHolder = new Runnable[1];
        renderHolder[0] = () -> {
            filterRow.removeAllViews();
            for (int i = 0; i < filterKeys.length; i++) {
                final String key = filterKeys[i];
                Button chip = UiKit.chip(ctx, filterLabels[i], key.equals(selectedFilter[0]));
                chip.setOnClickListener(v -> {
                    selectedFilter[0] = key;
                    renderHolder[0].run();
                });
                filterRow.addView(chip, UiKit.wrapSpaced(ctx, 0, 0, 6, 0));
            }
            renderGroupedRequirements(ctx, listHolder, allItems, selectedFilter[0]);
        };
        renderHolder[0].run();

        if (alertBox != null) {
            alertBox.setOnClickListener(v -> {
                selectedFilter[0] = "Rejected";
                renderHolder[0].run();
            });
        }

        return card;
    }

    private static void showQrPassDialog(Context ctx, JSONObject request) {
        JSONObject verification = request.optJSONObject("verification");
        if (verification == null) return;
        String vCode = UiKit.optText(verification, "code");
        String qrSvg = UiKit.optText(verification, "qrSvg");
        if (!qrSvg.trim().startsWith("<svg") || !qrSvg.contains("</svg>")) return;

        JSONObject student = request.optJSONObject("student");
        String fullName = student == null ? "" : UiKit.optText(student, "fullName");
        String studentNo = student == null ? "" : UiKit.optText(student, "studentNumber");
        String prog = student == null ? "" : UiKit.optText(student, "programCode");
        if (prog.isEmpty() && student != null) prog = UiKit.optText(student, "programName");
        String year = student == null ? "" : UiKit.optText(student, "yearLevel");

        LinearLayout box = new LinearLayout(ctx);
        box.setOrientation(LinearLayout.VERTICAL);
        box.setGravity(Gravity.CENTER_HORIZONTAL);
        int pad = UiKit.dp(ctx, 18);
        box.setPadding(pad, pad, pad, UiKit.dp(ctx, 8));

        box.addView(UiKit.text(ctx, "STUDENT CLEARANCE QR PASS", 11, true, UiKit.PRIMARY));
        if (!fullName.isEmpty()) {
            TextView nameView = UiKit.text(ctx, fullName, 17, true, UiKit.TEXT_DARK);
            nameView.setGravity(Gravity.CENTER);
            box.addView(nameView, UiKit.spaced(ctx, 0, 4, 0, 2));
        }
        StringBuilder meta = new StringBuilder();
        if (!studentNo.isEmpty()) meta.append(studentNo);
        if (!prog.isEmpty()) { if (meta.length() > 0) meta.append(" · "); meta.append(prog); }
        if (!year.isEmpty()) { if (meta.length() > 0) meta.append(" · "); meta.append(year); }
        if (meta.length() > 0) {
            TextView metaView = UiKit.text(ctx, meta.toString(), 12, false, UiKit.TEXT_MUTED);
            metaView.setGravity(Gravity.CENTER);
            box.addView(metaView, UiKit.spaced(ctx, 0, 0, 0, 12));
        }

        WebView qrView = new WebView(ctx);
        qrView.setBackgroundColor(Color.WHITE);
        String b64 = Base64.encodeToString(qrSvg.getBytes(StandardCharsets.UTF_8), Base64.NO_WRAP);
        String html = "<!doctype html><html><head><meta name='viewport' content='width=device-width,initial-scale=1'></head>"
            + "<body style='margin:0;padding:8px;background:#ffffff;display:flex;align-items:center;justify-content:center;'>"
            + "<img src='data:image/svg+xml;base64," + b64 + "' style='width:210px;height:210px;display:block;' alt='QR' />"
            + "</body></html>";
        qrView.loadDataWithBaseURL(null, html, "text/html", "UTF-8", null);
        LinearLayout.LayoutParams qrLp = new LinearLayout.LayoutParams(UiKit.dp(ctx, 232), UiKit.dp(ctx, 232));
        box.addView(qrView, qrLp);

        if (!vCode.isEmpty()) {
            box.addView(UiKit.text(ctx, vCode, 14, true, UiKit.PRIMARY), UiKit.spaced(ctx, 0, 10, 0, 4));
        }
        TextView hint = UiKit.text(ctx, "Show this QR to your Librarian, Instructor, Adviser, Office Staff, or Admin.", 12, false, UiKit.TEXT_MUTED);
        hint.setGravity(Gravity.CENTER);
        box.addView(hint, UiKit.spaced(ctx, 0, 2, 0, 0));

        AlertDialog dialog = new AlertDialog.Builder(ctx)
            .setView(box)
            .setPositiveButton("Done", null)
            .create();
        dialog.setOnDismissListener(d -> qrView.destroy());
        dialog.show();
    }

    private static void renderGroupedRequirements(
        Context ctx,
        LinearLayout listHolder,
        List<JSONObject> allItems,
        String filter
    ) {
        listHolder.removeAllViews();
        List<JSONObject> faculty = new ArrayList<>();
        List<JSONObject> offices = new ArrayList<>();
        int facultyApproved = 0;
        int facultyTotal = 0;
        int officeApproved = 0;
        int officeTotal = 0;

        for (JSONObject item : allItems) {
            boolean isInstructor = "INSTRUCTOR".equalsIgnoreCase(UiKit.optText(item, "responsibilityType"));
            String st = UiKit.optText(item, "status");
            boolean isApproved = "Approved".equalsIgnoreCase(st);
            if (isInstructor) {
                facultyTotal++;
                if (isApproved) facultyApproved++;
            } else {
                officeTotal++;
                if (isApproved) officeApproved++;
            }

            if (!matchesFilter(st, filter)) continue;
            if (isInstructor) faculty.add(item);
            else offices.add(item);
        }

        sortByUrgency(faculty);
        sortByUrgency(offices);

        if (faculty.isEmpty() && offices.isEmpty()) {
            listHolder.addView(
                UiKit.text(ctx, "No items match this filter.", 13, false, UiKit.TEXT_MUTED),
                UiKit.spaced(ctx, 4, 8, 4, 4)
            );
            return;
        }

        if (!faculty.isEmpty()) {
            String meta = "All".equals(filter)
                ? facultyApproved + "/" + facultyTotal + " cleared"
                : faculty.size() + " shown";
            int metaColor = ("All".equals(filter) && facultyApproved == facultyTotal && facultyTotal > 0)
                ? UiKit.APPROVE
                : UiKit.PRIMARY;
            listHolder.addView(UiKit.sectionHeader(ctx, "Subjects & Adviser", meta, metaColor), UiKit.spaced(ctx, 0, 2, 0, 4));
            appendRows(ctx, listHolder, faculty);
        }

        if (!offices.isEmpty()) {
            String meta = "All".equals(filter)
                ? officeApproved + "/" + officeTotal + " cleared"
                : offices.size() + " shown";
            int metaColor = ("All".equals(filter) && officeApproved == officeTotal && officeTotal > 0)
                ? UiKit.APPROVE
                : UiKit.PRIMARY;
            int topGap = faculty.isEmpty() ? 2 : 10;
            listHolder.addView(UiKit.sectionHeader(ctx, "Offices & Organizations", meta, metaColor), UiKit.spaced(ctx, 0, topGap, 0, 4));
            appendRows(ctx, listHolder, offices);
        }
    }

    private static boolean matchesFilter(String status, String filter) {
        if ("All".equals(filter)) return true;
        if ("Approved".equals(filter)) return "Approved".equalsIgnoreCase(status);
        if ("Rejected".equals(filter)) return "Rejected".equalsIgnoreCase(status);
        return !"Approved".equalsIgnoreCase(status) && !"Rejected".equalsIgnoreCase(status);
    }

    private static void sortByUrgency(List<JSONObject> list) {
        Collections.sort(list, (a, b) -> Integer.compare(statusRank(UiKit.optText(a, "status")), statusRank(UiKit.optText(b, "status"))));
    }

    private static int statusRank(String status) {
        if ("Rejected".equalsIgnoreCase(status)) return 0;
        if ("Approved".equalsIgnoreCase(status)) return 2;
        return 1;
    }

    private static void appendRows(Context ctx, LinearLayout holder, List<JSONObject> items) {
        for (int i = 0; i < items.size(); i++) {
            if (i > 0) {
                holder.addView(UiKit.divider(ctx), new LinearLayout.LayoutParams(
                    LinearLayout.LayoutParams.MATCH_PARENT, UiKit.dp(ctx, 1)
                ));
            }
            holder.addView(buildRequirementRow(ctx, items.get(i)), UiKit.spaced(ctx, 2, 10, 2, 10));
        }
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
        boolean needsStamp = instructions.toLowerCase(Locale.US).contains("stamp");
        boolean isApproved = "Approved".equalsIgnoreCase(status);
        boolean isActionRequired = "Rejected".equalsIgnoreCase(status);
        String signMode = needsStamp ? "Signature & Stamp" : "Signature";
        String badgeLabel = (isApproved && needsStamp) ? "Cleared & Stamped" : (isActionRequired ? "Action Required" : status);

        TextView name = UiKit.text(ctx, UiKit.optText(item, "requirementName"), 14, true, UiKit.TEXT_DARK);
        top.addView(name, UiKit.weightSpaced(ctx, 0, 0, 8, 0, 1f));
        top.addView(UiKit.statusBadge(ctx, badgeLabel));
        row.addView(top);

        String code = UiKit.optText(item, "requirementCode");
        String party = UiKit.optText(item, "responsibleParty");
        boolean mandatory = item.optBoolean("isMandatory", true);
        String decidedAt = UiKit.optText(item, "decidedAt");
        String decidedDate = decidedAt.length() >= 10 ? decidedAt.substring(0, 10) : decidedAt;

        StringBuilder meta = new StringBuilder();
        if (!code.isEmpty()) meta.append(code);
        if (!party.isEmpty()) {
            if (meta.length() > 0) meta.append(" · ");
            meta.append(party);
        }
        if (!mandatory) meta.append(" · Optional");
        row.addView(UiKit.text(ctx, meta.toString(), 12, false, UiKit.TEXT_MUTED), UiKit.spaced(ctx, 0, 3, 0, 0));

        if (isApproved) {
            StringBuilder signed = new StringBuilder("Signed (" + signMode + ")");
            if (!decidedDate.isEmpty()) signed.append(" · ").append(decidedDate);
            row.addView(UiKit.text(ctx, signed.toString(), 12, true, UiKit.APPROVE), UiKit.spaced(ctx, 0, 3, 0, 0));
        } else if (!instructions.isEmpty()) {
            row.addView(UiKit.text(ctx, instructions, 12, false, UiKit.TEXT_MUTED), UiKit.spaced(ctx, 0, 4, 0, 0));
        }

        String remark = UiKit.optText(item, "remark");
        if (isActionRequired) {
            LinearLayout box = UiKit.callout(ctx, UiKit.REJECT_BG, 0xFFF1C6C6);
            String whatToSettle = remark.isEmpty()
                ? "Please coordinate with " + (party.isEmpty() ? "this office/instructor" : party) + " to settle this requirement."
                : remark;
            box.addView(UiKit.text(ctx, "What to settle: " + whatToSettle, 12, true, UiKit.REJECT));
            box.addView(
                UiKit.text(ctx, "Once settled, the reviewer will mark this item Approved here.", 11, false, UiKit.TEXT_DARK),
                UiKit.spaced(ctx, 0, 2, 0, 0)
            );
            row.addView(box, UiKit.spaced(ctx, 0, 6, 0, 0));
        } else if (!remark.isEmpty()) {
            LinearLayout box = UiKit.callout(ctx, UiKit.BG_SUBTLE, UiKit.BORDER);
            box.addView(UiKit.text(ctx, "Reviewer note: " + remark, 12, false, UiKit.TEXT_DARK));
            row.addView(box, UiKit.spaced(ctx, 0, 6, 0, 0));
        }

        return row;
    }

    private static void printClearanceSlip(Context ctx, JSONObject request) {
        try {
            PrintManager pm = (PrintManager) ctx.getSystemService(Context.PRINT_SERVICE);
            if (pm == null) {
                Toast.makeText(ctx, "Printing is not available on this device.", Toast.LENGTH_SHORT).show();
                return;
            }
            String reqId = UiKit.optText(request, "requestId");
            String jobName = "CDCMS_Clearance_" + (reqId.isEmpty() ? "Slip" : reqId);
            WebView webView = new WebView(ctx);
            activePrintWebView = webView;
            webView.setWebViewClient(new WebViewClient() {
                @Override
                public void onPageFinished(WebView view, String url) {
                    pm.print(
                        jobName,
                        view.createPrintDocumentAdapter(jobName),
                        new PrintAttributes.Builder().build()
                    );
                    activePrintWebView = null;
                }
            });
            webView.loadDataWithBaseURL(null, buildPrintableHtml(request), "text/html", "UTF-8", null);
        } catch (Exception e) {
            Toast.makeText(ctx, "Unable to open print preview: " + e.getMessage(), Toast.LENGTH_SHORT).show();
        }
    }

    private static void shareClearanceSlip(Context ctx, JSONObject request) {
        try {
            Intent send = new Intent(Intent.ACTION_SEND);
            send.setType("text/plain");
            send.putExtra(Intent.EXTRA_SUBJECT, "Clearance #" + UiKit.optText(request, "requestId"));
            send.putExtra(Intent.EXTRA_TEXT, buildPlainTextSlip(request));
            ctx.startActivity(Intent.createChooser(send, "Share clearance slip"));
        } catch (Exception e) {
            Toast.makeText(ctx, "No app available to share clearance slip.", Toast.LENGTH_SHORT).show();
        }
    }

    private static String esc(String s) {
        return TextUtils.htmlEncode(s == null ? "" : s);
    }

    private static String buildPrintableHtml(JSONObject request) {
        String reqId = UiKit.optText(request, "requestId");
        String period = UiKit.optText(request, "academicPeriod");
        JSONObject student = request.optJSONObject("student");
        JSONObject completion = request.optJSONObject("completion");

        String fullName = student == null ? "" : UiKit.optText(student, "fullName");
        String studentNo = student == null ? "" : UiKit.optText(student, "studentNumber");
        String prog = student == null ? "" : UiKit.optText(student, "programCode");
        if (prog.isEmpty() && student != null) prog = UiKit.optText(student, "programName");
        String year = student == null ? "" : UiKit.optText(student, "yearLevel");
        String contact = student == null ? "" : UiKit.optText(student, "contactNumber");
        String courseYear = prog + (!prog.isEmpty() && !year.isEmpty() ? " · " : "") + year;
        String statusLabel = completion == null ? "In Progress" : completion.optString("displayLabel", "In Progress");

        StringBuilder html = new StringBuilder();
        html.append("<!DOCTYPE html><html><head><meta charset='utf-8'><style>")
            .append("body{font-family:sans-serif;color:#111;margin:20px;font-size:12px;}")
            .append("h1{font-size:18px;margin:0 0 4px 0;} .sub{color:#555;margin:0 0 12px 0;}")
            .append(".meta{width:100%;border-collapse:collapse;margin-bottom:14px;}")
            .append(".meta td{border:1px solid #ccc;padding:6px 8px;width:50%;}")
            .append(".items{width:100%;border-collapse:collapse;}")
            .append(".items th,.items td{border:1px solid #ccc;padding:6px 8px;text-align:left;vertical-align:top;}")
            .append(".items th{background:#f3f4f6;font-size:11px;}")
            .append(".ok{color:#15803d;font-weight:bold;} .rej{color:#b91c1c;font-weight:bold;}")
            .append("</style></head><body>");
        html.append("<h1>Student Digital Clearance Slip #").append(esc(reqId)).append("</h1>");
        html.append("<p class='sub'>").append(esc(period)).append(" · Status: <b>").append(esc(statusLabel)).append("</b></p>");
        html.append("<table class='meta'>")
            .append("<tr><td><b>Name:</b> ").append(esc(fullName)).append("</td><td><b>ID Number:</b> ").append(esc(studentNo)).append("</td></tr>")
            .append("<tr><td><b>Course / Year Level:</b> ").append(esc(courseYear)).append("</td><td><b>Contact No.:</b> ").append(esc(contact)).append("</td></tr>")
            .append("</table>");

        html.append("<table class='items'><thead><tr>")
            .append("<th>Code / Requirement</th><th>Signatory</th><th>Sign-off</th><th>Status</th><th>Date</th><th>Remark</th>")
            .append("</tr></thead><tbody>");

        JSONArray items = request.optJSONArray("requirements");
        if (items != null) {
            for (int i = 0; i < items.length(); i++) {
                JSONObject item = items.optJSONObject(i);
                if (item == null) continue;
                String code = UiKit.optText(item, "requirementCode");
                String name = UiKit.optText(item, "requirementName");
                String party = UiKit.optText(item, "responsibleParty");
                String status = UiKit.optText(item, "status");
                String instructions = UiKit.optText(item, "instructions");
                String decidedAt = UiKit.optText(item, "decidedAt");
                String date = decidedAt.length() >= 10 ? decidedAt.substring(0, 10) : decidedAt;
                String remark = UiKit.optText(item, "remark");
                boolean needsStamp = instructions.toLowerCase(Locale.US).contains("stamp");
                boolean isApproved = "Approved".equalsIgnoreCase(status);
                String signMode = needsStamp ? "Signature & Stamp" : "Signature";
                String badge = (isApproved && needsStamp) ? "Cleared & Stamped" : ("Rejected".equalsIgnoreCase(status) ? "Action Required" : status);
                String cls = isApproved ? "ok" : ("Rejected".equalsIgnoreCase(status) ? "rej" : "");

                html.append("<tr>")
                    .append("<td><b>").append(esc(code)).append("</b><br>").append(esc(name)).append("</td>")
                    .append("<td>").append(esc(party)).append("</td>")
                    .append("<td>").append(esc(signMode)).append("</td>")
                    .append("<td class='").append(cls).append("'>").append(esc(badge)).append("</td>")
                    .append("<td>").append(esc(date.isEmpty() ? "—" : date)).append("</td>")
                    .append("<td>").append(esc(remark.isEmpty() ? "—" : remark)).append("</td>")
                    .append("</tr>");
            }
        }
        html.append("</tbody></table>");
        JSONObject verification = request.optJSONObject("verification");
        if (verification != null) {
            String vCode = UiKit.optText(verification, "code");
            String vUrl = UiKit.optText(verification, "url");
            String qrSvg = UiKit.optText(verification, "qrSvg");
            html.append("<div style='display:flex;align-items:center;gap:12px;margin-top:16px;padding:10px;border:1px solid #cbd5e1;border-radius:6px;page-break-inside:avoid;'>");
            if (qrSvg.trim().startsWith("<svg") && qrSvg.contains("</svg>")) {
                String b64 = Base64.encodeToString(qrSvg.getBytes(StandardCharsets.UTF_8), Base64.NO_WRAP);
                html.append("<img src='data:image/svg+xml;base64,").append(b64).append("' width='88' height='88' alt='QR' />");
            }
            html.append("<div><div style='font-size:10px;color:#555;letter-spacing:1px;font-weight:bold;'>DIGITAL VERIFICATION</div>")
                .append("<div style='font-size:14px;font-weight:bold;margin:2px 0;'>").append(esc(vCode)).append("</div>")
                .append("<div style='font-size:11px;color:#444;'>Scan QR or verify online: ").append(esc(vUrl)).append("</div></div></div>");
        }
        html.append("</body></html>");
        return html.toString();
    }

    private static String buildPlainTextSlip(JSONObject request) {
        StringBuilder sb = new StringBuilder();
        sb.append("STUDENT CLEARANCE SLIP #").append(UiKit.optText(request, "requestId")).append("\n");
        String period = UiKit.optText(request, "academicPeriod");
        if (!period.isEmpty()) sb.append("Period: ").append(period).append("\n");

        JSONObject student = request.optJSONObject("student");
        if (student != null) {
            sb.append("Name: ").append(UiKit.optText(student, "fullName")).append("\n");
            sb.append("ID No.: ").append(UiKit.optText(student, "studentNumber")).append("\n");
            String prog = UiKit.optText(student, "programCode");
            if (prog.isEmpty()) prog = UiKit.optText(student, "programName");
            String year = UiKit.optText(student, "yearLevel");
            sb.append("Course / Year: ").append(prog);
            if (!prog.isEmpty() && !year.isEmpty()) sb.append(" · ");
            sb.append(year).append("\n");
            String contact = UiKit.optText(student, "contactNumber");
            if (!contact.isEmpty()) sb.append("Contact No.: ").append(contact).append("\n");
        }

        JSONObject completion = request.optJSONObject("completion");
        if (completion != null) {
            sb.append("Status: ").append(completion.optString("displayLabel", "In Progress"))
              .append(" (").append(completion.optInt("mandatoryApproved", 0))
              .append("/").append(completion.optInt("mandatoryTotal", 0)).append(" mandatory approved)\n");
        }
        sb.append("\nSIGNATORIES:\n");

        JSONArray items = request.optJSONArray("requirements");
        if (items != null) {
            for (int i = 0; i < items.length(); i++) {
                JSONObject item = items.optJSONObject(i);
                if (item == null) continue;
                String status = UiKit.optText(item, "status");
                String instructions = UiKit.optText(item, "instructions");
                boolean needsStamp = instructions.toLowerCase(Locale.US).contains("stamp");
                boolean isApproved = "Approved".equalsIgnoreCase(status);
                String badge = (isApproved && needsStamp) ? "Cleared & Stamped" : ("Rejected".equalsIgnoreCase(status) ? "Action Required" : status);
                String decidedAt = UiKit.optText(item, "decidedAt");
                String date = decidedAt.length() >= 10 ? decidedAt.substring(0, 10) : decidedAt;

                sb.append("- [").append(badge).append("] ")
                  .append(UiKit.optText(item, "requirementCode")).append(" ")
                  .append(UiKit.optText(item, "requirementName"))
                  .append(" (").append(UiKit.optText(item, "responsibleParty")).append(")");
                if (!date.isEmpty()) sb.append(" · ").append(date);
                String remark = UiKit.optText(item, "remark");
                if (!remark.isEmpty()) sb.append(" | Remark: ").append(remark);
                sb.append("\n");
            }
        }
        JSONObject verification = request.optJSONObject("verification");
        if (verification != null) {
            String vCode = UiKit.optText(verification, "code");
            String vUrl = UiKit.optText(verification, "url");
            if (!vCode.isEmpty()) {
                sb.append("\nVerification Code: ").append(vCode).append("\n");
                if (!vUrl.isEmpty()) sb.append("Verify URL: ").append(vUrl).append("\n");
            }
        }
        return sb.toString();
    }
}
