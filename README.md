# Мій дохід — free web version

## Put it online with GitHub Pages ($0, about 10 minutes, once)
1. In the iPhone Files app, tap the zip to unpack it.
2. In Safari, sign in or create a free account at github.com.
3. Create a new **public** repository named `miydohid`.
4. "Add file" > "Upload files": choose all the files from the folder, then "Commit changes".
5. Repository Settings > Pages > Source "Deploy from a branch", branch `main`, folder `/ (root)`, Save.
6. After a minute or two the link is `https://YOURNAME.github.io/miydohid/`.

Only the app's code is public. His money records stay on his phone and are never uploaded.

## Install on his iPhone
1. Open the link in **Safari**.
2. Share > "Add to Home Screen" (На екран «Додому»).
3. From now on open it **only from the icon**. Do this before entering anything.

## Reminders
Settings (⚙︎) > «Додати нагадування в Календар», then choose Calendar in the share sheet.
If Calendar is not offered: "Save to Files", then tap the saved file.
If that fails too, make repeating reminders by hand in the Reminders app.
Unlike the native app, «Сьогодні витрат не було» does not silence that day's calendar alert.

## Check on the phone before real use
- Add an expense and weekly income, close the app, reopen: both are still there.
- Turn on Airplane mode: the app still opens.
- Calendar reminders appear on the right dates.
- Save a backup to Files.

## Keep the data safe
Deleting the icon or clearing Safari website data can erase the records. Save a backup monthly.

## Tests
`node test.js` (calculations, monthly reports, recurring payments, duplicate prevention).
