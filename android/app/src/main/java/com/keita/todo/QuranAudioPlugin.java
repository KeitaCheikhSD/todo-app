package com.keita.todo;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * Pont entre le lecteur du Coran (JavaScript) et le service Android qui garde la lecture
 * active écran éteint et affiche les commandes sur l'écran de verrouillage.
 */
@CapacitorPlugin(name = "QuranAudio")
public class QuranAudioPlugin extends Plugin {

    static QuranAudioPlugin instance;

    @Override
    public void load() {
        instance = this;
    }

    @PluginMethod
    public void update(PluginCall call) {
        String title = call.getString("title", "Coran");
        String subtitle = call.getString("subtitle", "");
        boolean playing = Boolean.TRUE.equals(call.getBoolean("playing", false));
        try {
            QuranAudioService.update(getContext(), title, subtitle, playing);
            call.resolve();
        } catch (Exception e) {
            call.reject(e.getMessage());
        }
    }

    @PluginMethod
    public void stop(PluginCall call) {
        QuranAudioService.stop(getContext());
        call.resolve();
    }

    /** Commande venue de la notification, de l'écran verrouillé ou d'un casque. */
    static void emit(String action) {
        QuranAudioPlugin p = instance;
        if (p == null) return;
        JSObject data = new JSObject();
        data.put("action", action);
        p.notifyListeners("action", data);
    }
}
