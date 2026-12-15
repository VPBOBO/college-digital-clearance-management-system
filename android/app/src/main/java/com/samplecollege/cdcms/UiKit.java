package com.samplecollege.cdcms;

import android.content.Context;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.text.InputType;
import android.view.Gravity;
import android.view.View;
import android.widget.Button;
import android.widget.EditText;
import android.widget.LinearLayout;
import android.widget.TextView;

import org.json.JSONObject;

/** Reusable design tokens and view factories shared across all CDCMS role workspaces. */
public final class UiKit {
    public static final int BG_PAGE = 0xFFF4F7FA;
    public static final int BG_CARD = 0xFFFFFFFF;
    public static final int BG_SUBTLE = 0xFFF0F4F8;
    public static final int BORDER = 0xFFD9E3EC;

    public static final int PRIMARY = 0xFF173654;
    public static final int PRIMARY_SOFT = 0xFFE6EEF6;
    public static final int TEXT_DARK = 0xFF13263B;
    public static final int TEXT_MUTED = 0xFF5D7085;

    public static final int APPROVE = 0xFF197044;
    public static final int APPROVE_BG = 0xFFE6F5ED;
    public static final int REJECT = 0xFFB03434;
    public static final int REJECT_BG = 0xFFFCECEC;
    public static final int PENDING = 0xFF9A6700;
    public static final int PENDING_BG = 0xFFFFF5DB;

    private UiKit() {}

    public static int dp(Context ctx, int value) {
        return Math.round(value * ctx.getResources().getDisplayMetrics().density);
    }

    public static GradientDrawable roundedBg(Context ctx, int fillColor, int strokeColor, int radiusDp) {
        GradientDrawable drawable = new GradientDrawable();
        drawable.setColor(fillColor);
        drawable.setCornerRadius(dp(ctx, radiusDp));
        if (strokeColor != 0) {
            drawable.setStroke(dp(ctx, 1), strokeColor);
        }
        return drawable;
    }

    public static LinearLayout card(Context ctx) {
        LinearLayout box = new LinearLayout(ctx);
        box.setOrientation(LinearLayout.VERTICAL);
        box.setPadding(dp(ctx, 16), dp(ctx, 16), dp(ctx, 16), dp(ctx, 16));
        box.setBackground(roundedBg(ctx, BG_CARD, BORDER, 12));
        return box;
    }

    public static LinearLayout callout(Context ctx, int bgColor, int strokeColor) {
        LinearLayout box = new LinearLayout(ctx);
        box.setOrientation(LinearLayout.VERTICAL);
        box.setPadding(dp(ctx, 12), dp(ctx, 10), dp(ctx, 12), dp(ctx, 10));
        box.setBackground(roundedBg(ctx, bgColor, strokeColor, 8));
        return box;
    }

    public static TextView text(Context ctx, String value, int sizeSp, boolean bold, int color) {
        TextView view = new TextView(ctx);
        view.setText(value);
        view.setTextSize(sizeSp);
        view.setTextColor(color);
        if (bold) {
            view.setTypeface(Typeface.DEFAULT, Typeface.BOLD);
        }
        return view;
    }

    public static TextView badge(Context ctx, String value, int textColor, int bgColor) {
        TextView view = text(ctx, value, 11, true, textColor);
        view.setPadding(dp(ctx, 10), dp(ctx, 4), dp(ctx, 10), dp(ctx, 4));
        view.setBackground(roundedBg(ctx, bgColor, 0, 20));
        return view;
    }

    public static TextView statusBadge(Context ctx, String status) {
        if ("Approved".equals(status) || "Requirements Complete".equals(status) || "Cleared & Stamped".equals(status)) {
            return badge(ctx, status, APPROVE, APPROVE_BG);
        }
        if ("Rejected".equals(status) || "Action Required".equals(status) || "Needs Attention".equals(status)) {
            return badge(ctx, status, REJECT, REJECT_BG);
        }
        return badge(ctx, status == null || status.isEmpty() ? "Pending" : status, PENDING, PENDING_BG);
    }

    public static Button button(Context ctx, String label, int bgColor, int textColor) {
        Button btn = new Button(ctx);
        btn.setText(label);
        btn.setAllCaps(false);
        btn.setTextSize(14);
        btn.setTypeface(Typeface.DEFAULT, Typeface.BOLD);
        btn.setTextColor(textColor);
        btn.setBackground(roundedBg(ctx, bgColor, bgColor == BG_CARD ? BORDER : 0, 10));
        btn.setPadding(dp(ctx, 14), dp(ctx, 10), dp(ctx, 14), dp(ctx, 10));
        btn.setMinHeight(dp(ctx, 48));
        return btn;
    }

    public static Button chip(Context ctx, String label, boolean active) {
        Button btn = new Button(ctx);
        btn.setText(label);
        btn.setAllCaps(false);
        btn.setTextSize(12);
        btn.setTypeface(Typeface.DEFAULT, active ? Typeface.BOLD : Typeface.NORMAL);
        btn.setTextColor(active ? 0xFFFFFFFF : PRIMARY);
        btn.setBackground(roundedBg(ctx, active ? PRIMARY : PRIMARY_SOFT, active ? 0 : BORDER, 20));
        btn.setPadding(dp(ctx, 12), dp(ctx, 7), dp(ctx, 12), dp(ctx, 7));
        btn.setMinHeight(dp(ctx, 36));
        btn.setMinWidth(0);
        btn.setMinimumWidth(0);
        return btn;
    }

    public static Button outlineChip(Context ctx, String label) {
        Button btn = new Button(ctx);
        btn.setText(label);
        btn.setAllCaps(false);
        btn.setTextSize(12);
        btn.setTypeface(Typeface.DEFAULT, Typeface.BOLD);
        btn.setTextColor(TEXT_DARK);
        btn.setBackground(roundedBg(ctx, BG_CARD, BORDER, 20));
        btn.setPadding(dp(ctx, 12), dp(ctx, 6), dp(ctx, 12), dp(ctx, 6));
        btn.setMinHeight(dp(ctx, 34));
        btn.setMinWidth(0);
        btn.setMinimumWidth(0);
        return btn;
    }

    public static LinearLayout sectionHeader(Context ctx, String title, String meta, int metaColor) {
        LinearLayout row = new LinearLayout(ctx);
        row.setOrientation(LinearLayout.HORIZONTAL);
        row.setGravity(Gravity.CENTER_VERTICAL);
        row.setPadding(dp(ctx, 10), dp(ctx, 7), dp(ctx, 10), dp(ctx, 7));
        row.setBackground(roundedBg(ctx, BG_SUBTLE, 0, 8));
        row.addView(text(ctx, title, 12, true, TEXT_DARK), weightSpaced(ctx, 0, 0, 8, 0, 1f));
        if (meta != null && !meta.isEmpty()) {
            row.addView(text(ctx, meta, 11, true, metaColor));
        }
        return row;
    }

    public static EditText input(Context ctx, String hint, boolean password) {
        EditText edit = new EditText(ctx);
        edit.setHint(hint);
        edit.setHintTextColor(0xFF8B9CB0);
        edit.setTextColor(TEXT_DARK);
        edit.setTextSize(14);
        edit.setSingleLine(true);
        edit.setPadding(dp(ctx, 12), dp(ctx, 11), dp(ctx, 12), dp(ctx, 11));
        edit.setBackground(roundedBg(ctx, BG_CARD, BORDER, 10));
        if (password) {
            edit.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_PASSWORD);
        } else {
            edit.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_FLAG_NO_SUGGESTIONS);
        }
        return edit;
    }

    public static EditText multilineInput(Context ctx, String hint) {
        EditText edit = new EditText(ctx);
        edit.setHint(hint);
        edit.setHintTextColor(0xFF8B9CB0);
        edit.setTextColor(TEXT_DARK);
        edit.setTextSize(14);
        edit.setMinLines(2);
        edit.setMaxLines(4);
        edit.setGravity(Gravity.TOP | Gravity.START);
        edit.setPadding(dp(ctx, 12), dp(ctx, 10), dp(ctx, 12), dp(ctx, 10));
        edit.setBackground(roundedBg(ctx, BG_CARD, BORDER, 10));
        edit.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_FLAG_MULTI_LINE);
        return edit;
    }

    public static View divider(Context ctx) {
        final int h = Math.max(1, dp(ctx, 1));
        View line = new View(ctx) {
            @Override
            protected void onMeasure(int widthMeasureSpec, int heightMeasureSpec) {
                setMeasuredDimension(getDefaultSize(getSuggestedMinimumWidth(), widthMeasureSpec), h);
            }
        };
        line.setBackgroundColor(BORDER);
        return line;
    }

    public static LinearLayout.LayoutParams spaced(Context ctx, int l, int t, int r, int b) {
        LinearLayout.LayoutParams p = new LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.MATCH_PARENT,
            LinearLayout.LayoutParams.WRAP_CONTENT
        );
        p.setMargins(dp(ctx, l), dp(ctx, t), dp(ctx, r), dp(ctx, b));
        return p;
    }

    public static LinearLayout.LayoutParams wrapSpaced(Context ctx, int l, int t, int r, int b) {
        LinearLayout.LayoutParams p = new LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.WRAP_CONTENT,
            LinearLayout.LayoutParams.WRAP_CONTENT
        );
        p.setMargins(dp(ctx, l), dp(ctx, t), dp(ctx, r), dp(ctx, b));
        return p;
    }

    public static LinearLayout.LayoutParams weightSpaced(Context ctx, int l, int t, int r, int b, float weight) {
        LinearLayout.LayoutParams p = new LinearLayout.LayoutParams(
            0,
            LinearLayout.LayoutParams.WRAP_CONTENT,
            weight
        );
        p.setMargins(dp(ctx, l), dp(ctx, t), dp(ctx, r), dp(ctx, b));
        return p;
    }

    public static String formatTimestamp(String raw) {
        if (raw == null) return "";
        String s = raw.trim();
        if (s.length() >= 16 && (s.charAt(10) == 'T' || s.charAt(10) == ' ')) {
            return s.substring(0, 10) + " · " + s.substring(11, 16);
        }
        return s.length() >= 10 ? s.substring(0, 10) : s;
    }

    public static String optText(JSONObject obj, String... keys) {
        if (obj == null) return "";
        for (String key : keys) {
            if (!obj.isNull(key)) {
                String value = obj.optString(key, "").trim();
                if (!value.isEmpty() && !"null".equalsIgnoreCase(value)) {
                    return value;
                }
            }
        }
        return "";
    }
}
