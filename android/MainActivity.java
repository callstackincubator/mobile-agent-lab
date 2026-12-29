package dev.example.wallet;

import android.app.Activity;
import android.content.res.ColorStateList;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.graphics.drawable.RippleDrawable;
import android.os.Bundle;
import android.view.Gravity;
import android.view.View;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;

import static android.view.ViewGroup.LayoutParams.MATCH_PARENT;
import static android.view.ViewGroup.LayoutParams.WRAP_CONTENT;

/** A fully offline demo. All balances, transactions and card actions are synthetic. */
public final class MainActivity extends Activity {
    private static final boolean DARK_MODE = false;
    private static final boolean HIDE_BALANCE = false;
    private static final String HEADLINE = "My wallet";

    private boolean dark = DARK_MODE;
    private boolean hidden = HIDE_BALANCE;
    private boolean frozen;
    private int ink, muted, surface;
    private static final int GREEN = 0xff103d32;

    @Override public void onCreate(Bundle saved) {
        super.onCreate(saved);
        if (saved != null) {
            dark = saved.getBoolean("dark");
            hidden = saved.getBoolean("hidden");
            frozen = saved.getBoolean("frozen");
        }
        render();
    }

    @Override protected void onSaveInstanceState(Bundle out) {
        out.putBoolean("dark", dark);
        out.putBoolean("hidden", hidden);
        out.putBoolean("frozen", frozen);
        super.onSaveInstanceState(out);
    }

    private void render() {
        ink = dark ? 0xfff4f8f6 : 0xff152822;
        muted = dark ? 0xffa4bbb2 : 0xff60726c;
        surface = dark ? 0xff20342d : Color.WHITE;
        int background = dark ? 0xff101f1b : 0xfff2f6f4;
        getWindow().getDecorView().setSystemUiVisibility(dark ? 0 :
            View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR | View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR);
        getWindow().setStatusBarColor(background);
        getWindow().setNavigationBarColor(background);

        ScrollView scroll = new ScrollView(this);
        scroll.setBackgroundColor(background);
        scroll.setOnApplyWindowInsetsListener((v, insets) -> {
            v.setPadding(insets.getSystemWindowInsetLeft(), insets.getSystemWindowInsetTop(),
                insets.getSystemWindowInsetRight(), insets.getSystemWindowInsetBottom());
            return insets;
        });
        LinearLayout page = stack();
        scroll.addView(page);
        page.setPadding(dp(18), dp(18), dp(18), dp(24));

        LinearLayout header = row();
        header.addView(label(HEADLINE, 28, ink, true), fill());
        header.addView(action(dark ? "Dark mode" : "Light mode", surface, ink, v -> {
            dark = !dark;
            render();
        }));
        page.addView(header);

        LinearLayout card = stack();
        card.setPadding(dp(20), dp(22), dp(20), dp(20));
        GradientDrawable gradient = new GradientDrawable(GradientDrawable.Orientation.TL_BR,
            new int[]{0xffc7fce6, 0xff65e3b2});
        gradient.setCornerRadius(dp(24));
        card.setBackground(gradient);
        card.addView(label("Available balance", 15, GREEN, false));
        TextView amount = label(hidden ? "••••••" : "$1,250.00", 40, GREEN, true);
        amount.setLetterSpacing(-0.04f);
        card.addView(amount, below(4));
        LinearLayout identity = row();
        identity.addView(label("VISA   ••••  4242", 14, GREEN, true), fill());
        TextView status = label(frozen ? "Card frozen" : "Card active", 13,
            frozen ? 0xff70330c : GREEN, true);
        status.setPadding(dp(11), dp(6), dp(11), dp(6));
        status.setBackground(round(frozen ? 0xffffebcc : 0x80ffffff, 16));
        identity.addView(status);
        card.addView(identity, below(25));
        page.addView(card, below(16));

        LinearLayout controls = row();
        controls.addView(action(hidden ? "Show balance" : "Hide balance", surface, ink, v -> {
            hidden = !hidden;
            render();
        }), fill());
        LinearLayout.LayoutParams right = fill();
        right.setMarginStart(dp(10));
        controls.addView(action(frozen ? "Unfreeze card" : "Freeze card",
            dark ? 0xff79ecc1 : GREEN, dark ? GREEN : Color.WHITE, v -> {
                frozen = !frozen;
                render();
            }), right);
        page.addView(controls, below(12));

        page.addView(label("Recent activity", 20, ink, true), below(26));
        LinearLayout feed = stack();
        feed.setBackground(round(surface, 20));
        feed.setPadding(dp(14), dp(6), dp(14), dp(6));
        transaction(feed, "C", 0xffffe7d3, "Corner Café", "Today · Coffee", "−$4.50");
        transaction(feed, "S", 0xffc7fce6, "Sam Rivers", "Today · Transfer", "+$80.00");
        transaction(feed, "M", 0xffe6dfff, "Metro", "Yesterday · Transit", "−$12.00");
        transaction(feed, "F", 0xffd5ecff, "Fresh Market", "Yesterday · Groceries", "−$38.60");
        page.addView(feed, below(12));
        TextView note = label("Wallet demo  ·  Sample data", 12, muted, false);
        note.setGravity(Gravity.CENTER);
        page.addView(note, below(20));
        setContentView(scroll);
    }

    private void transaction(LinearLayout feed, String initial, int tint, String title, String detail, String value) {
        LinearLayout line = row();
        line.setPadding(0, dp(11), 0, dp(11));
        TextView icon = label(initial, 16, GREEN, true);
        icon.setGravity(Gravity.CENTER);
        icon.setBackground(round(tint, 20));
        line.addView(icon, dp(38), dp(38));
        LinearLayout info = stack();
        info.setPadding(dp(12), 0, dp(4), 0);
        info.addView(label(title, 15, ink, true));
        info.addView(label(detail, 12, muted, false));
        line.addView(info, fill());
        line.addView(label(value, 15, value.startsWith("+") ? (dark ? 0xff71edbc : 0xff007348) : ink, true));
        feed.addView(line);
    }

    private Button action(String title, int bg, int fg, View.OnClickListener onClick) {
        Button button = new Button(this);
        button.setAllCaps(false);
        button.setText(title);
        button.setTextSize(14);
        button.setTextColor(fg);
        button.setLetterSpacing(0);
        button.setTypeface(Typeface.DEFAULT_BOLD);
        button.setMinHeight(dp(48));
        button.setPadding(dp(12), dp(8), dp(12), dp(8));
        button.setStateListAnimator(null);
        button.setBackground(new RippleDrawable(ColorStateList.valueOf(0x307f9d92), round(bg, 16), null));
        button.setOnClickListener(onClick);
        return button;
    }

    private TextView label(String title, int size, int color, boolean bold) {
        TextView text = new TextView(this);
        text.setText(title);
        text.setTextSize(size);
        text.setTextColor(color);
        if (bold) text.setTypeface(Typeface.DEFAULT_BOLD);
        return text;
    }

    private GradientDrawable round(int color, int radius) {
        GradientDrawable shape = new GradientDrawable();
        shape.setColor(color);
        shape.setCornerRadius(dp(radius));
        return shape;
    }

    private LinearLayout stack() {
        LinearLayout layout = new LinearLayout(this);
        layout.setOrientation(LinearLayout.VERTICAL);
        return layout;
    }

    private LinearLayout row() {
        LinearLayout layout = new LinearLayout(this);
        layout.setGravity(Gravity.CENTER_VERTICAL);
        return layout;
    }

    private LinearLayout.LayoutParams fill() {
        return new LinearLayout.LayoutParams(0, WRAP_CONTENT, 1);
    }

    private LinearLayout.LayoutParams below(int margin) {
        LinearLayout.LayoutParams params = new LinearLayout.LayoutParams(MATCH_PARENT, WRAP_CONTENT);
        params.topMargin = dp(margin);
        return params;
    }

    private int dp(int value) {
        return Math.round(value * getResources().getDisplayMetrics().density);
    }
}
