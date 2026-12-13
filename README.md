# Star Cineplex Seat Finder

The desktop browser extension searches the dates Star Cineplex has posted for your chosen branch. It checks live seat maps and shows the best group for each matching showtime, with up to four showtimes on screen.

## Install

1. Extract the ZIP into a folder you can keep. If you already have the extension folder, use it directly.
2. Open your browser’s **Extensions** page (`brave://extensions` in Brave, `chrome://extensions` in Chrome, or `edge://extensions` in Edge).
3. Turn on **Developer mode**, choose **Load unpacked**, and select the folder containing `manifest.json`.

For an existing installation, extract the updated files into the same folder, click **Reload** on the extension’s card, and reopen the finder.

## Sign in first

1. In the same browser profile where you installed the extension, open Star Cineplex and choose **My tickets → Sign in**. [Star Cineplex sign-in](https://starcineplex.com/login?returnTo=/tickets)
2. Sign in with your email and password. If you previously signed in through an email link, choose **Set your password**. If you’re new to Star Cineplex, choose **Create account**.

## Run the seat finder

1. Open your browser’s **Extensions** menu and click **Star Cineplex Seat Finder**.
2. Choose a branch, then pick a movie from its live list of titles with showtimes on sale. Use **Refresh schedule** to update the movies and dates, or **Enter a movie title…** to watch for a movie before showtimes go on sale.
3. Select a **Show date** from the posted schedule or leave it on **Any posted date**. To watch for a future date, select **Choose a date…** and pick the date. The filter uses the Bangladesh calendar day when the show starts.
4. Pick **Before noon**, **Noon–5 PM**, or **5 PM onward** to filter showtimes with one click. **Any time** is the default. For an exact range, choose **Custom** and type times like `6 PM` and `8:30 PM`. Leave either end blank for an open range, or enter a range such as `10 PM` to `1 AM` to include both late-night and early-morning starts.
5. Enter your seat count and total ticket budget in taka. Choose **Check seats** to scan once or **Watch for seats** to check about once a minute. Keep the finder tab and browser open while watching. The finder sends a desktop notification when a match is found if browser notifications are enabled.
6. Choose **Review seats** on a showtime. The preview highlights the recommended seats and shows the screen, rows, aisles and seat availability. Confirm the seats and price, then select **Approve and select seats**. The extension waits for Star Cineplex to show the exact approved selection and total before clicking **Continue**. If the cinema’s controls do not accept every selection, the extension leaves the official tab open and highlights the approved seats so you can select any remaining ones there.
7. Review the final amount and pay on Star Cineplex. If your session has expired, sign in again when prompted. The finder’s budget applies to the ticket total shown on the seat map. Any fees disclosed later appear in the cinema’s checkout.

If Star Cineplex requests a security check, complete it on the official tab. If the cinema reports that it could not hold the seats, tap the approved seats again if they are available, then click **Continue**. If a seat is gone, run a fresh check in the finder.

The default ranking weighs closeness to the horizontal center and middle rows against price. Use **Closest to center** or **Lowest price** to prioritize one factor. **Center seats only** skips groups outside the middle portion of the hall. Each group sits in one row, with no gaps or aisles between seats.
