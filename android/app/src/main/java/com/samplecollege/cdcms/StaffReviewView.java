package com.samplecollege.cdcms;

import android.app.AlertDialog;
import android.content.Context;
import android.text.Editable;
import android.text.TextWatcher;
import android.view.Gravity;
import android.view.View;
import android.widget.Button;
import android.widget.CheckBox;
import android.widget.EditText;
import android.widget.HorizontalScrollView;
import android.widget.LinearLayout;
import android.widget.TextView;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.TreeMap;
import java.util.TreeSet;
import java.util.Locale;

/**
 * Reusable review workspace shared by both Office Reviewers (/api/staff/review-items)
 * and Instructors (/api/instructor/review-items). Remarks are always optional.
 */
public final class StaffReviewView {
    public enum Mode {
        OFFICE("OFFICE REVIEWER", "Office review queue", "/api/staff/review-items", "office_name", "Office"),
        INSTRUCTOR("INSTRUCTOR", "Instructor review queue", "/api/instructor/review-items", "instructor_name", "Instructor");

        public final String badgeLabel;
        public final String title;
        public final String endpointBase;
        public final String ownerField;
        public final String ownerPrefix;

        Mode(String badgeLabel, String title, String endpointBase, String ownerField, String ownerPrefix) {
            this.badgeLabel = badgeLabel;
            this.title = title;
            this.endpointBase = endpointBase;
            this.ownerField = ownerField;
            this.ownerPrefix = ownerPrefix;
        }
    }

    public interface Actions {
        void onFilterChanged(String status);
        void onSubmitDecision(String recordId, String decision, String remark);
        void onBulkApprove(List<String> recordIds);
        void onScanQr();
        void onClearScannedStudent();
    }

    private static final String[] FILTERS = { "Pending", "Rejected", "Approved", "All" };

    private static String filterLabel(String status) {
        if ("Rejected".equals(status)) return "Action Required";
        return status;
    }

    private static final String[] QUICK_REMARKS = {
        "Incomplete requirements",
        "Missing submission",
        "Pending verification",
        "Please coordinate with reviewer"
    };

    private StaffReviewView() {}

    public static void render(
        Context ctx,
        LinearLayout container,
        Mode mode,
        String activeFilter,
        JSONObject payload,
        JSONObject scannedStudent,
        Actions actions
    ) {
        container.removeAllViews();

        List<JSONObject> allItems = new ArrayList<>();
        JSONArray items = payload == null ? null : payload.optJSONArray("items");
        if (items != null) {
            for (int i = 0; i < items.length(); i++) {
                JSONObject item = items.optJSONObject(i);
                if (item != null) allItems.add(item);
            }
        }

        // Show shared context once when uniform; fall back to per-card display when multi-office or multi-term
        String sharedOwner = "";
        String sharedPeriod = "";
        boolean uniformOwner = true;
        boolean uniformPeriod = true;
        if (!allItems.isEmpty()) {
            sharedOwner = UiKit.optText(allItems.get(0), mode.ownerField);
            sharedPeriod = UiKit.optText(allItems.get(0), "academic_period");
            for (int i = 1; i < allItems.size(); i++) {
                JSONObject it = allItems.get(i);
                if (!sharedOwner.equals(UiKit.optText(it, mode.ownerField))) uniformOwner = false;
                if (!sharedPeriod.equals(UiKit.optText(it, "academic_period"))) uniformPeriod = false;
            }
            StringBuilder ctxLine = new StringBuilder();
            if (uniformOwner && !sharedOwner.isEmpty()) ctxLine.append(sharedOwner);
            if (uniformPeriod && !sharedPeriod.isEmpty()) {
                if (ctxLine.length() > 0) ctxLine.append(" · ");
                ctxLine.append(sharedPeriod);
            }
            if (ctxLine.length() > 0) {
                container.addView(
                    UiKit.text(ctx, ctxLine.toString(), 12, false, UiKit.TEXT_MUTED),
                    UiKit.spaced(ctx, 2, 0, 0, 8)
                );
            }
        }

        final boolean showCardOwner = !uniformOwner;
        final boolean showCardPeriod = !uniformPeriod;

        // Filter chips bar
        HorizontalScrollView filterScroll = new HorizontalScrollView(ctx);
        filterScroll.setHorizontalScrollBarEnabled(false);
        LinearLayout filterRow = new LinearLayout(ctx);
        filterRow.setOrientation(LinearLayout.HORIZONTAL);
        for (String status : FILTERS) {
            boolean selected = status.equals(activeFilter);
            Button chip = UiKit.chip(ctx, filterLabel(status), selected);
            chip.setOnClickListener(v -> actions.onFilterChanged(status));
            filterRow.addView(chip, UiKit.wrapSpaced(ctx, 0, 0, 8, 0));
        }
        filterScroll.addView(filterRow);
        container.addView(filterScroll, UiKit.spaced(ctx, 0, 0, 0, 10));

        // Quick QR scanner button for walk-up student passes
        Button scanQrBtn = UiKit.button(ctx, "Scan Student QR Pass", UiKit.PRIMARY, 0xFFFFFFFF);
        scanQrBtn.setOnClickListener(v -> actions.onScanQr());
        container.addView(scanQrBtn, UiKit.spaced(ctx, 0, 0, 0, 8));

        // Active QR match banner (when a student's QR was scanned)
        String scannedStudentNo = "";
        if (scannedStudent != null) {
            JSONObject st = scannedStudent.optJSONObject("student");
            String vCode = UiKit.optText(scannedStudent, "verificationCode");
            String sName = st == null ? "" : UiKit.optText(st, "fullName");
            scannedStudentNo = st == null ? "" : UiKit.optText(st, "studentNumber");
            String sProg = st == null ? "" : UiKit.optText(st, "programCode", "programName");
            String sYear = st == null ? "" : UiKit.optText(st, "yearLevel");

            LinearLayout banner = UiKit.callout(ctx, UiKit.PRIMARY_SOFT, UiKit.PRIMARY);
            LinearLayout bTop = new LinearLayout(ctx);
            bTop.setOrientation(LinearLayout.HORIZONTAL);
            bTop.setGravity(Gravity.CENTER_VERTICAL);
            bTop.addView(
                UiKit.text(ctx, "QR PASS MATCHED" + (vCode.isEmpty() ? "" : " · " + vCode), 11, true, UiKit.PRIMARY),
                UiKit.weightSpaced(ctx, 0, 0, 8, 0, 1f)
            );
            Button clearQrBtn = UiKit.outlineChip(ctx, "Clear");
            clearQrBtn.setOnClickListener(v -> actions.onClearScannedStudent());
            bTop.addView(clearQrBtn);
            banner.addView(bTop);

            if (!sName.isEmpty()) {
                banner.addView(UiKit.text(ctx, sName, 15, true, UiKit.TEXT_DARK), UiKit.spaced(ctx, 0, 4, 0, 2));
            }
            StringBuilder bMeta = new StringBuilder();
            if (!scannedStudentNo.isEmpty()) bMeta.append(scannedStudentNo);
            if (!sProg.isEmpty()) { if (bMeta.length() > 0) bMeta.append(" · "); bMeta.append(sProg); }
            if (!sYear.isEmpty()) { if (bMeta.length() > 0) bMeta.append(" · "); bMeta.append(sYear); }
            if (bMeta.length() > 0) {
                banner.addView(UiKit.text(ctx, bMeta.toString(), 12, false, UiKit.TEXT_MUTED));
            }
            container.addView(banner, UiKit.spaced(ctx, 0, 0, 0, 8));
        }

        // Search input for quick queue lookup
        EditText searchInput = UiKit.input(ctx, "Search student name, ID, program, or code…", false);
        if (!scannedStudentNo.isEmpty()) {
            searchInput.setText(scannedStudentNo);
        }
        container.addView(searchInput, UiKit.spaced(ctx, 0, 0, 0, 8));

        // Collect distinct Program and Requirement options from current queue
        final List<String> programOptions = new ArrayList<>();
        final Map<String, String> reqOptionsMap = new TreeMap<>();
        {
            Set<String> progSet = new TreeSet<>(String.CASE_INSENSITIVE_ORDER);
            for (JSONObject item : allItems) {
                String prog = UiKit.optText(item, "program_name") + " " +
            UiKit.optText(item, "year_level").trim();
                if (!prog.isEmpty()) progSet.add(prog);
                String rCode = UiKit.optText(item, "requirement_code").trim();
                String rName = UiKit.optText(item, "requirement_name").trim();
                String rKey = !rCode.isEmpty() ? rCode : rName;
                if (!rKey.isEmpty()) {
                    reqOptionsMap.put(rKey, (!rCode.isEmpty() && !rName.isEmpty()) ? (rCode + " — " + rName) : rKey);
                }
            }
            programOptions.addAll(progSet);
        }
        final List<String> reqKeys = new ArrayList<>(reqOptionsMap.keySet());
        final String[] selectedProgram = { "" };
        final String[] selectedReqKey = { "" };

        // Secondary filter row: Program picker, Requirement picker, and Clear button
        HorizontalScrollView subFilterScroll = new HorizontalScrollView(ctx);
        subFilterScroll.setHorizontalScrollBarEnabled(false);
        LinearLayout subFilterRow = new LinearLayout(ctx);
        subFilterRow.setOrientation(LinearLayout.HORIZONTAL);
        Button programFilterBtn = UiKit.chip(ctx, "Program: All ▾", false);
        Button reqFilterBtn = UiKit.chip(ctx, "Requirement: All ▾", false);
        Button clearFiltersBtn = UiKit.chip(ctx, "Clear filters", false);
        clearFiltersBtn.setVisibility(View.GONE);
        if (!programOptions.isEmpty()) {
            subFilterRow.addView(programFilterBtn, UiKit.wrapSpaced(ctx, 0, 0, 8, 0));
        }
        if (!reqKeys.isEmpty()) {
            subFilterRow.addView(reqFilterBtn, UiKit.wrapSpaced(ctx, 0, 0, 8, 0));
        }
        subFilterRow.addView(clearFiltersBtn, UiKit.wrapSpaced(ctx, 0, 0, 0, 0));
        subFilterScroll.addView(subFilterRow);
        if (!programOptions.isEmpty() || !reqKeys.isEmpty()) {
            container.addView(subFilterScroll, UiKit.spaced(ctx, 0, 0, 0, 8));
        }

        TextView countView = UiKit.text(ctx, "", 12, true, UiKit.TEXT_MUTED);
        container.addView(countView, UiKit.spaced(ctx, 2, 0, 0, 10));

        // Bulk approval toolbar (shown when approvable items are visible)
        LinearLayout bulkBar = UiKit.callout(ctx, UiKit.BG_SUBTLE, UiKit.BORDER);
        bulkBar.setOrientation(LinearLayout.HORIZONTAL);
        bulkBar.setGravity(Gravity.CENTER_VERTICAL);
        bulkBar.setVisibility(View.GONE);
        CheckBox selectAllBox = new CheckBox(ctx);
        selectAllBox.setText("Select all");
        selectAllBox.setTextColor(UiKit.TEXT_DARK);
        selectAllBox.setTextSize(13f);
        Button bulkApproveBtn = UiKit.chip(ctx, "Approve (0)", true);
        bulkApproveBtn.setEnabled(false);
        bulkBar.addView(selectAllBox, UiKit.weightSpaced(ctx, 0, 0, 8, 0, 1f));
        bulkBar.addView(bulkApproveBtn);
        container.addView(bulkBar, UiKit.spaced(ctx, 0, 0, 0, 10));

        LinearLayout listHolder = new LinearLayout(ctx);
        listHolder.setOrientation(LinearLayout.VERTICAL);
        container.addView(listHolder, UiKit.spaced(ctx, 0, 0, 0, 0));

        final Set<String> selectedIds = new LinkedHashSet<>();
        final List<String> visibleApprovableIds = new ArrayList<>();
        final boolean[] syncingSelectAll = { false };

        Runnable syncBulkBar = () -> {
            int selCount = 0;
            for (String id : visibleApprovableIds) {
                if (selectedIds.contains(id)) selCount++;
            }
            bulkBar.setVisibility(visibleApprovableIds.isEmpty() ? View.GONE : View.VISIBLE);
            selectAllBox.setText("Select all (" + visibleApprovableIds.size() + ")");
            bulkApproveBtn.setText("Approve (" + selCount + ")");
            bulkApproveBtn.setEnabled(selCount > 0);
            bulkApproveBtn.setAlpha(selCount > 0 ? 1f : 0.45f);
            syncingSelectAll[0] = true;
            selectAllBox.setChecked(!visibleApprovableIds.isEmpty() && selCount == visibleApprovableIds.size());
            syncingSelectAll[0] = false;
        };

        Runnable[] renderRef = new Runnable[1];
        renderRef[0] = () -> {
            String q = searchInput.getText().toString().trim().toLowerCase(Locale.US);
            String progF = selectedProgram[0];
            String reqF = selectedReqKey[0];
            boolean hasActiveSubFilter = !q.isEmpty() || !progF.isEmpty() || !reqF.isEmpty();

            programFilterBtn.setText(progF.isEmpty() ? "Program: All ▾" : ("Program: " + progF + " ▾"));
            reqFilterBtn.setText(reqF.isEmpty() ? "Requirement: All ▾" : ("Req: " + reqF + " ▾"));
            clearFiltersBtn.setVisibility(hasActiveSubFilter ? View.VISIBLE : View.GONE);

            listHolder.removeAllViews();
            visibleApprovableIds.clear();
            int shown = 0;
            for (JSONObject item : allItems) {
                if (!progF.isEmpty() && !progF.equalsIgnoreCase(UiKit.optText(item, "program_name").trim())) continue;
                if (!reqF.isEmpty()) {
                    String rCode = UiKit.optText(item, "requirement_code").trim();
                    String rName = UiKit.optText(item, "requirement_name").trim();
                    String rKey = !rCode.isEmpty() ? rCode : rName;
                    if (!reqF.equalsIgnoreCase(rKey)) continue;
                }
                if (!matchesQuery(item, q)) continue;
                String recId = UiKit.optText(item, "record_id");
                if (isApprovable(item) && !recId.isEmpty()) {
                    visibleApprovableIds.add(recId);
                }
                listHolder.addView(
                    buildItemCard(ctx, mode, item, showCardOwner, showCardPeriod, selectedIds, syncBulkBar, actions),
                    UiKit.spaced(ctx, 0, 0, 0, 12)
                );
                shown++;
            }
            syncBulkBar.run();
            String countText = hasActiveSubFilter
                ? (shown + " of " + allItems.size() + " item" + (allItems.size() == 1 ? "" : "s") + " (" + filterLabel(activeFilter) + ")")
                : (shown + " item" + (shown == 1 ? "" : "s") + " (" + filterLabel(activeFilter) + ")");
            countView.setText(countText);
            if (shown == 0) {
                LinearLayout empty = UiKit.card(ctx);
                empty.addView(UiKit.text(ctx, "No matching review items", 15, true, UiKit.TEXT_DARK));
                empty.addView(
                    UiKit.text(
                        ctx,
                        !hasActiveSubFilter
                            ? "Queue is clear for the " + filterLabel(activeFilter) + " filter."
                            : "Try clearing search or Program/Requirement filters, or switch status tabs.",
                        13,
                        false,
                        UiKit.TEXT_MUTED
                    ),
                    UiKit.spaced(ctx, 0, 4, 0, 0)
                );
                listHolder.addView(empty, UiKit.spaced(ctx, 0, 2, 0, 8));
            }
        };

        programFilterBtn.setOnClickListener(v -> {
            String[] labels = new String[programOptions.size() + 1];
            labels[0] = "All programs";
            int checkedIdx = 0;
            for (int i = 0; i < programOptions.size(); i++) {
                labels[i + 1] = programOptions.get(i);
                if (programOptions.get(i).equalsIgnoreCase(selectedProgram[0])) checkedIdx = i + 1;
            }
            new AlertDialog.Builder(ctx)
                .setTitle("Filter by Program")
                .setSingleChoiceItems(labels, checkedIdx, (dialog, which) -> {
                    selectedProgram[0] = which == 0 ? "" : programOptions.get(which - 1);
                    dialog.dismiss();
                    renderRef[0].run();
                })
                .setNegativeButton("Cancel", null)
                .show();
        });

        reqFilterBtn.setOnClickListener(v -> {
            String[] labels = new String[reqKeys.size() + 1];
            labels[0] = "All requirements";
            int checkedIdx = 0;
            for (int i = 0; i < reqKeys.size(); i++) {
                String k = reqKeys.get(i);
                labels[i + 1] = reqOptionsMap.get(k);
                if (k.equalsIgnoreCase(selectedReqKey[0])) checkedIdx = i + 1;
            }
            new AlertDialog.Builder(ctx)
                .setTitle("Filter by Requirement")
                .setSingleChoiceItems(labels, checkedIdx, (dialog, which) -> {
                    selectedReqKey[0] = which == 0 ? "" : reqKeys.get(which - 1);
                    dialog.dismiss();
                    renderRef[0].run();
                })
                .setNegativeButton("Cancel", null)
                .show();
        });

        clearFiltersBtn.setOnClickListener(v -> {
            if (scannedStudent != null) {
                actions.onClearScannedStudent();
                return;
            }
            selectedProgram[0] = "";
            selectedReqKey[0] = "";
            if (searchInput.getText().length() > 0) {
                searchInput.setText("");
            } else {
                renderRef[0].run();
            }
        });

        selectAllBox.setOnCheckedChangeListener((buttonView, isChecked) -> {
            if (syncingSelectAll[0]) return;
            if (isChecked) selectedIds.addAll(visibleApprovableIds);
            else selectedIds.removeAll(visibleApprovableIds);
            renderRef[0].run();
        });
        bulkApproveBtn.setOnClickListener(v -> {
            List<String> targetIds = new ArrayList<>();
            for (String id : visibleApprovableIds) {
                if (selectedIds.contains(id)) targetIds.add(id);
            }
            if (targetIds.isEmpty()) return;
            new AlertDialog.Builder(ctx)
                .setTitle("Approve " + targetIds.size() + " selected item" + (targetIds.size() == 1 ? "" : "s") + "?")
                .setMessage("Mark all " + targetIds.size() + " selected requirements as Approved? Approved items are final.")
                .setPositiveButton("Approve Selected", (dialog, which) -> {
                    bulkApproveBtn.setEnabled(false);
                    actions.onBulkApprove(targetIds);
                })
                .setNegativeButton("Cancel", null)
                .show();
        });
        renderRef[0].run();
        searchInput.addTextChangedListener(new TextWatcher() {
            @Override public void beforeTextChanged(CharSequence s, int start, int count, int after) {}
            @Override public void onTextChanged(CharSequence s, int start, int before, int count) {}
            @Override public void afterTextChanged(Editable s) { renderRef[0].run(); }
        });
    }

    private static boolean matchesQuery(JSONObject item, String query) {
        if (query.isEmpty()) return true;
        String haystack = (
            UiKit.optText(item, "student_name") + " " +
            UiKit.optText(item, "student_number") + " " +
            UiKit.optText(item, "requirement_code") + " " +
            UiKit.optText(item, "requirement_name") + " " +
            UiKit.optText(item, "program_name")
        ).toLowerCase(Locale.US);
        return haystack.contains(query);
    }

    private static boolean isApprovable(JSONObject item) {
        String status = UiKit.optText(item, "status");
        if (!"Pending".equals(status) && !"Rejected".equals(status)) return false;
        return item.optBoolean("assignment_is_active", true);
    }

    private static LinearLayout buildItemCard(
        Context ctx,
        Mode mode,
        JSONObject item,
        boolean showOwner,
        boolean showPeriod,
        Set<String> selectedIds,
        Runnable onSelectionChanged,
        Actions actions
    ) {
        LinearLayout card = UiKit.card(ctx);

        final String recordId = UiKit.optText(item, "record_id");
        final String code = UiKit.optText(item, "requirement_code");
        final String reqName = UiKit.optText(item, "requirement_name");
        final String studentName = UiKit.optText(item, "student_name");
        final String studentNumber = UiKit.optText(item, "student_number");
        final String programName = UiKit.optText(item, "program_name");
        final String yearLevel = UiKit.optText(item, "year_level");
        final String contactNumber = UiKit.optText(item, "contact_number");
        final String owner = UiKit.optText(item, mode.ownerField);
        final String period = UiKit.optText(item, "academic_period");
        final String status = UiKit.optText(item, "status");
        final String instructions = UiKit.optText(item, "requirement_instructions");
        final String latestRemark = UiKit.optText(item, "latest_remark");
        final String decidedAt = UiKit.optText(item, "decided_at");
        final boolean mandatory = item.optBoolean("is_mandatory", true);
        final boolean needsStamp = instructions.toLowerCase(Locale.US).contains("stamp");
        final boolean isApproved = "Approved".equalsIgnoreCase(status);
        final boolean isActionRequired = "Rejected".equalsIgnoreCase(status);
        final String signMode = needsStamp ? "Signature & Stamp" : "Signature";
        final String badgeLabel = (isApproved && needsStamp) ? "Cleared & Stamped" : (isActionRequired ? "Action Required" : status);

        LinearLayout top = new LinearLayout(ctx);
        top.setOrientation(LinearLayout.HORIZONTAL);
        top.setGravity(Gravity.CENTER_VERTICAL);

        if (isApprovable(item) && !recordId.isEmpty()) {
            CheckBox check = new CheckBox(ctx);
            check.setChecked(selectedIds.contains(recordId));
            check.setOnCheckedChangeListener((btn, checked) -> {
                if (checked) selectedIds.add(recordId);
                else selectedIds.remove(recordId);
                onSelectionChanged.run();
            });
            top.addView(check, UiKit.wrapSpaced(ctx, 0, 0, 4, 0));
        }

        LinearLayout titleCol = new LinearLayout(ctx);
        titleCol.setOrientation(LinearLayout.VERTICAL);
        if (!code.isEmpty()) {
            titleCol.addView(UiKit.text(ctx, code + (mandatory ? " · Mandatory" : " · Optional"), 11, true, UiKit.PRIMARY));
        }
        titleCol.addView(UiKit.text(ctx, reqName, 15, true, UiKit.TEXT_DARK), UiKit.spaced(ctx, 0, 2, 0, 0));
        top.addView(titleCol, UiKit.weightSpaced(ctx, 0, 0, 8, 0, 1f));
        top.addView(UiKit.statusBadge(ctx, badgeLabel));
        card.addView(top);

        // Focused student metadata box (includes office/period only when queue spans multiple)
        LinearLayout studentBox = UiKit.callout(ctx, UiKit.BG_SUBTLE, UiKit.BORDER);
        studentBox.addView(UiKit.text(ctx, studentName, 14, true, UiKit.TEXT_DARK));
        StringBuilder sub = new StringBuilder(studentNumber);
        if (!programName.isEmpty()) sub.append(" · ").append(programName);
        if (!yearLevel.isEmpty()) sub.append(" · ").append(yearLevel);
        if (!contactNumber.isEmpty()) sub.append("\nContact: ").append(contactNumber);
        if ((showOwner && !owner.isEmpty()) || (showPeriod && !period.isEmpty())) {
            sub.append("\n");
            if (showOwner && !owner.isEmpty()) sub.append(mode.ownerPrefix).append(": ").append(owner);
            if (showPeriod && !period.isEmpty()) {
                if (showOwner && !owner.isEmpty()) sub.append(" · ");
                sub.append(period);
            }
        }
        studentBox.addView(UiKit.text(ctx, sub.toString(), 12, false, UiKit.TEXT_MUTED), UiKit.spaced(ctx, 0, 2, 0, 0));
        card.addView(studentBox, UiKit.spaced(ctx, 0, 10, 0, 0));

        String decidedDate = decidedAt.length() >= 10 ? decidedAt.substring(0, 10) : decidedAt;
        StringBuilder signoff = new StringBuilder(isApproved ? "Signed (" + signMode + ")" : "Sign-off: " + signMode);
        if (!decidedDate.isEmpty()) signoff.append(" · ").append(decidedDate);
        card.addView(
            UiKit.text(ctx, signoff.toString(), 12, true, isApproved ? UiKit.APPROVE : UiKit.TEXT_MUTED),
            UiKit.spaced(ctx, 0, 8, 0, 0)
        );

        if (!isApproved && !instructions.isEmpty()) {
            card.addView(UiKit.text(ctx, instructions, 12, false, UiKit.TEXT_MUTED), UiKit.spaced(ctx, 0, 4, 0, 0));
        }

        if (!latestRemark.isEmpty()) {
            LinearLayout remBox = UiKit.callout(
                ctx,
                isActionRequired ? UiKit.REJECT_BG : UiKit.BG_SUBTLE,
                isActionRequired ? 0xFFF1C6C6 : UiKit.BORDER
            );
            remBox.addView(UiKit.text(
                ctx,
                (isActionRequired ? "Deficiency note: " : "Recorded note: ") + latestRemark,
                12,
                isActionRequired,
                isActionRequired ? UiKit.REJECT : UiKit.TEXT_DARK
            ));
            card.addView(remBox, UiKit.spaced(ctx, 0, 8, 0, 0));
        }

        if ("Pending".equals(status)) {
            LinearLayout primaryRow = new LinearLayout(ctx);
            primaryRow.setOrientation(LinearLayout.HORIZONTAL);

            Button approveBtn = UiKit.button(ctx, needsStamp ? "Approve & Stamp" : "Approve", UiKit.APPROVE, 0xFFFFFFFF);
            Button rejectBtn = UiKit.button(ctx, "Flag Deficiency", UiKit.BG_CARD, UiKit.REJECT);
            primaryRow.addView(approveBtn, UiKit.weightSpaced(ctx, 0, 0, 6, 0, 1f));
            primaryRow.addView(rejectBtn, UiKit.weightSpaced(ctx, 6, 0, 0, 0, 1f));
            card.addView(primaryRow, UiKit.spaced(ctx, 0, 12, 0, 0));

            // Expandable optional-remark deficiency panel
            LinearLayout rejectPanel = UiKit.callout(ctx, 0xFFFCF6F6, 0xFFF1C6C6);
            rejectPanel.setVisibility(View.GONE);
            rejectPanel.addView(UiKit.text(ctx, "What does the student need to settle? (optional)", 12, true, UiKit.TEXT_DARK));
            rejectPanel.addView(
                UiKit.text(ctx, "Once settled, open the Action Required tab to approve this item.", 11, false, UiKit.TEXT_MUTED),
                UiKit.spaced(ctx, 0, 2, 0, 0)
            );

            final EditText remarkInput = UiKit.multilineInput(ctx, "Tap a quick note or describe what to settle…");

            HorizontalScrollView chipScroll = new HorizontalScrollView(ctx);
            chipScroll.setHorizontalScrollBarEnabled(false);
            LinearLayout chipRow = new LinearLayout(ctx);
            chipRow.setOrientation(LinearLayout.HORIZONTAL);
            for (final String preset : QUICK_REMARKS) {
                Button chip = UiKit.chip(ctx, preset, false);
                chip.setOnClickListener(v -> {
                    String current = remarkInput.getText().toString().trim();
                    remarkInput.setText(preset.equals(current) ? "" : preset);
                    remarkInput.setSelection(remarkInput.getText().length());
                });
                chipRow.addView(chip, UiKit.wrapSpaced(ctx, 0, 0, 6, 0));
            }
            chipScroll.addView(chipRow);
            rejectPanel.addView(chipScroll, UiKit.spaced(ctx, 0, 6, 0, 8));
            rejectPanel.addView(remarkInput, UiKit.spaced(ctx, 0, 0, 0, 10));

            LinearLayout confirmRow = new LinearLayout(ctx);
            confirmRow.setOrientation(LinearLayout.HORIZONTAL);
            Button confirmRejectBtn = UiKit.button(ctx, "Mark Action Required", UiKit.REJECT, 0xFFFFFFFF);
            Button cancelRejectBtn = UiKit.button(ctx, "Cancel", UiKit.BG_CARD, UiKit.TEXT_DARK);
            confirmRow.addView(confirmRejectBtn, UiKit.weightSpaced(ctx, 0, 0, 6, 0, 1f));
            confirmRow.addView(cancelRejectBtn, UiKit.weightSpaced(ctx, 6, 0, 0, 0, 1f));
            rejectPanel.addView(confirmRow);
            card.addView(rejectPanel, UiKit.spaced(ctx, 0, 10, 0, 0));

            approveBtn.setOnClickListener(v -> new AlertDialog.Builder(ctx)
                .setTitle(needsStamp ? "Approve & stamp requirement?" : "Approve requirement?")
                .setMessage((needsStamp ? "Approve and stamp " : "Approve ") + code + " for " + studentName + "? Approved items are final.")
                .setPositiveButton(needsStamp ? "Approve & Stamp" : "Approve", (dialog, which) -> {
                    approveBtn.setEnabled(false);
                    rejectBtn.setEnabled(false);
                    actions.onSubmitDecision(recordId, "Approved", null);
                })
                .setNegativeButton("Cancel", null)
                .show());

            rejectBtn.setOnClickListener(v -> {
                primaryRow.setVisibility(View.GONE);
                rejectPanel.setVisibility(View.VISIBLE);
            });

            cancelRejectBtn.setOnClickListener(v -> {
                rejectPanel.setVisibility(View.GONE);
                primaryRow.setVisibility(View.VISIBLE);
            });

            confirmRejectBtn.setOnClickListener(v -> {
                confirmRejectBtn.setEnabled(false);
                actions.onSubmitDecision(recordId, "Rejected", remarkInput.getText().toString());
            });
        } else if (isActionRequired) {
            LinearLayout resolveBox = UiKit.callout(ctx, UiKit.BG_SUBTLE, UiKit.BORDER);
            resolveBox.addView(UiKit.text(
                ctx,
                "On hold for student action. Once settled, tap below to clear and approve.",
                12,
                false,
                UiKit.TEXT_MUTED
            ));
            String resolveLabel = needsStamp ? "Resolve & Stamp" : "Resolve & Approve";
            Button resolveBtn = UiKit.button(ctx, resolveLabel, UiKit.APPROVE, 0xFFFFFFFF);
            resolveBox.addView(resolveBtn, UiKit.spaced(ctx, 0, 8, 0, 0));
            card.addView(resolveBox, UiKit.spaced(ctx, 0, 12, 0, 0));

            resolveBtn.setOnClickListener(v -> new AlertDialog.Builder(ctx)
                .setTitle(needsStamp ? "Resolve deficiency & stamp?" : "Resolve deficiency & approve?")
                .setMessage("Confirm that " + studentName + " has settled " + code + " and mark it Approved?")
                .setPositiveButton(resolveLabel, (dialog, which) -> {
                    resolveBtn.setEnabled(false);
                    actions.onSubmitDecision(recordId, "Approved", null);
                })
                .setNegativeButton("Cancel", null)
                .show());
        }

        return card;
    }
}
