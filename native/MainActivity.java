package com.pictopaint.app;

import android.os.Bundle;

import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(PictopaintServerPlugin.class);
        super.onCreate(savedInstanceState);
    }
}
