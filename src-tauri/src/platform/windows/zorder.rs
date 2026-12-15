//! Pile des fenêtres : garder l'île devant les fenêtres ordinaires.
//!
//! L'île est créée « toujours au premier plan » (WS_EX_TOPMOST). Windows la laisse parfois glisser sous des
//! fenêtres ordinaires tout en gardant le marqueur (vu le 15/12/2026 : Outlook et Teams devant l'île sur
//! l'écran du haut, l'île 52ᵉ de la pile, 7 fenêtres ordinaires au-dessus). On lit les fenêtres posées
//! au-dessus d'elle (`GW_HWNDPREV`) et, si l'une est ordinaire et visible, on la remet en tête des fenêtres
//! « au premier plan » (`HWND_TOPMOST`), sans la déplacer ni l'activer. Décision : `island_needs_raise`.

use windows_sys::Win32::Foundation::HWND;
use windows_sys::Win32::UI::WindowsAndMessaging::{
    GetWindow, GetWindowLongW, IsWindowVisible, SetWindowPos, GWL_EXSTYLE, GW_HWNDPREV,
    HWND_TOPMOST, SWP_ASYNCWINDOWPOS, SWP_NOACTIVATE, SWP_NOMOVE, SWP_NOOWNERZORDER, SWP_NOSIZE,
    WS_EX_TOPMOST,
};

use crate::platform::{island_needs_raise, StackedWindow};

/// Au plus autant de fenêtres lues au-dessus de l'île (garde-fou si la pile change pendant la lecture).
const MAX_ABOVE: usize = 512;

/// Remonte l'île devant les fenêtres ordinaires si l'une est passée au-dessus d'elle.
pub fn keep_island_on_top(window: &tauri::WebviewWindow) {
    let hwnd = match window.hwnd() {
        Ok(hwnd) => hwnd.0 as HWND,
        Err(e) => {
            log::debug!("pile des fenêtres de l'île illisible : {e}");
            return;
        }
    };
    // SAFETY : handle de fenêtre vivant fourni par Tauri ; les fenêtres lues au-dessus ne sont que
    // consultées (un handle devenu invalide entre deux appels rend simplement 0).
    unsafe {
        if IsWindowVisible(hwnd) == 0 {
            return;
        }
        if !island_needs_raise(is_topmost(hwnd), WindowsAbove::new(hwnd)) {
            return;
        }
        // Asynchrone : la fenêtre appartient au thread principal, ce thread-ci ne l'attend pas.
        let flags = SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE | SWP_NOOWNERZORDER | SWP_ASYNCWINDOWPOS;
        if SetWindowPos(hwnd, HWND_TOPMOST, 0, 0, 0, 0, flags) == 0 {
            log::warn!(
                "île : impossible de la remettre au premier plan ({})",
                std::io::Error::last_os_error()
            );
        } else {
            log::info!("île repassée devant les fenêtres ordinaires");
        }
    }
}

unsafe fn is_topmost(hwnd: HWND) -> bool {
    (GetWindowLongW(hwnd, GWL_EXSTYLE) as u32) & WS_EX_TOPMOST != 0
}

/// Fenêtres au-dessus de `hwnd`, de la plus proche à la plus haute de la pile.
struct WindowsAbove {
    next: HWND,
    read: usize,
}

impl WindowsAbove {
    unsafe fn new(hwnd: HWND) -> Self {
        Self {
            next: GetWindow(hwnd, GW_HWNDPREV),
            read: 0,
        }
    }
}

impl Iterator for WindowsAbove {
    type Item = StackedWindow;

    fn next(&mut self) -> Option<StackedWindow> {
        if self.next.is_null() || self.read >= MAX_ABOVE {
            return None;
        }
        let hwnd = self.next;
        self.read += 1;
        // SAFETY : lectures seules sur un handle de la pile ; invalide = 0, fin de la lecture au prochain tour.
        unsafe {
            self.next = GetWindow(hwnd, GW_HWNDPREV);
            Some(StackedWindow {
                visible: IsWindowVisible(hwnd) != 0,
                topmost: is_topmost(hwnd),
            })
        }
    }
}
