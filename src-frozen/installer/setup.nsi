; רושם על בסיס ONLYOFFICE – קובץ התקנה, למשתמש הנוכחי ובלי הרשאות מנהל
; בנייה: python build.py installer
Unicode true
!define NAME "רושם אופיס"
!define ID "RoshemOffice"
!define UNINST "Software\Microsoft\Windows\CurrentVersion\Uninstall\${ID}"
!define PROGID "RoshemOffice.Docx"
!define WEBVIEW "Software\Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}"
Name "${NAME} ${VERSION}"
OutFile "${OUTFILE}"
; בלי בחירת תיקייה: ההסרה מוחקת תיקיות שלמות, ולכן הן תמיד בתיקייה של התוכנה בלבד
InstallDir "$LOCALAPPDATA\Programs\${ID}"
RequestExecutionLevel user
SetCompressor /SOLID lzma
BrandingText "${NAME} ${VERSION}"
VIProductVersion "${NUMBER}"
VIAddVersionKey /LANG=1037 "ProductName" "Roshem Office"
VIAddVersionKey /LANG=1037 "FileDescription" "Roshem Office Setup"
VIAddVersionKey /LANG=1037 "FileVersion" "${VERSION}"
VIAddVersionKey /LANG=1037 "ProductVersion" "${VERSION}"
VIAddVersionKey /LANG=1037 "LegalCopyright" "AGPL-3.0"
!include "MUI2.nsh"
!include "LogicLib.nsh"
!include "FileFunc.nsh"
!define MUI_ICON "${SRC}\ui\roshem.ico"
!define MUI_UNICON "${SRC}\ui\roshem.ico"
!define MUI_WELCOMEPAGE_TITLE "התקנת ${NAME}"
!define MUI_WELCOMEPAGE_TEXT "כתיבה ב־ONLYOFFICE, בתוך העימוד התורני של רושם.$\r$\n$\r$\nההתקנה למשתמש הנוכחי ואינה דורשת הרשאות מנהל. נדרש הרכיב Microsoft Edge WebView2 Runtime, שמותקן ברוב המחשבים.$\r$\n$\r$\nלחצו 'הבא' כדי להמשיך."
!define MUI_FINISHPAGE_RUN "$INSTDIR\roshem-office.exe"
!define MUI_FINISHPAGE_RUN_TEXT "הפעלת ${NAME}"
!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_LICENSE "${DIST}\LICENSE-ONLYOFFICE.txt"
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "Hebrew"

; אי אפשר להחליף תוכנה פתוחה, וסגירה בכוח הייתה מאבדת מה שלא נשמר
!macro WaitClosed UN
Function ${UN}WaitClosed
  again:
  ${If} ${FileExists} "$INSTDIR\roshem-office.exe"
    ClearErrors
    FileOpen $0 "$INSTDIR\roshem-office.exe" a
    ${If} ${Errors}
      MessageBox MB_RETRYCANCEL|MB_ICONEXCLAMATION "${NAME} פתוח. שמרו את העבודה, סגרו את החלון ולחצו על 'נסה שנית'." /SD IDCANCEL IDRETRY again
      Abort
    ${EndIf}
    FileClose $0
  ${EndIf}
FunctionEnd
!macroend
!insertmacro WaitClosed ""
!insertmacro WaitClosed "un."

; בודקים מקום לפני שמוחקים את הגרסה הקודמת, אחרת התקנה שנעצרת באמצע משאירה בלי תוכנה
; $1 – הגודל של הקבצים ב־KB. המתקין פורש אותם גם לקובץ זמני, ולכן צריך פי שניים. מה שהגרסה הקודמת תופסת מתפנה
Function WaitRoom
  StrCpy $2 0
  ${If} ${FileExists} "$INSTDIR\*.*"
    ${GetSize} "$INSTDIR" "/S=0K" $2 $3 $4
  ${EndIf}
  IntOp $1 $1 * 2
  IntOp $1 $1 - $2
  IntOp $1 $1 / 1024
  IntOp $1 $1 + 30
  ${GetRoot} "$INSTDIR" $5
  again:
  ${DriveSpace} "$5\" "/D=F /S=M" $6
  ${If} $6 < $1
    IntOp $7 $1 - $6
    MessageBox MB_RETRYCANCEL|MB_ICONEXCLAMATION "אין די מקום בכונן $5$\r$\n$\r$\nפנויים $6 מגה, וההתקנה צריכה $1. צריך לפנות עוד $7 מגה וללחוץ על 'נסה שנית'.$\r$\n$\r$\nשום דבר לא השתנה במחשב." /SD IDCANCEL IDRETRY again
    Abort
  ${EndIf}
FunctionEnd

!macro RemoveFiles
  RMDir /r "$INSTDIR\converter"
  RMDir /r "$INSTDIR\editors"
  RMDir /r "$INSTDIR\fonts"
  RMDir /r "$INSTDIR\pane"
  RMDir /r "$INSTDIR\ui"
  Delete "$INSTDIR\roshem-office.exe"
  Delete "$INSTDIR\3DPARTYLICENSE.txt"
  Delete "$INSTDIR\LICENSE-Wails.txt"
  Delete "$INSTDIR\NOTICE.txt"
  Delete "$INSTDIR\COMPONENTS.txt"
  Delete "$INSTDIR\LICENSE-ONLYOFFICE.txt"
!macroend

Section "" Main
  Call WaitClosed
  SectionGetSize ${Main} $1
  Call WaitRoom
  ; הממיר בנוי על ספריות הריצה של Visual C++. Sysnative – המתקין עצמו הוא של 32 סיביות
  ${IfNot} ${FileExists} "$WINDIR\Sysnative\vcruntime140_1.dll"
    MessageBox MB_OK|MB_ICONINFORMATION "במחשב חסר הרכיב Microsoft Visual C++ Redistributable (x64), ובלעדיו מסמכים לא ייפתחו. ההתקנה תמשיך; יש להתקין אותו מהאתר של Microsoft." /SD IDOK
  ${EndIf}
  ; הרכיב שמצייר את החלון, למחשב כולו או למשתמש
  ReadRegStr $0 HKLM "${WEBVIEW}" "pv"
  ${If} $0 == ""
    ReadRegStr $0 HKCU "${WEBVIEW}" "pv"
  ${EndIf}
  ${If} $0 == ""
  ${OrIf} $0 == "0.0.0.0"
    MessageBox MB_OK|MB_ICONINFORMATION "במחשב חסר הרכיב Microsoft Edge WebView2 Runtime, ובלעדיו החלון לא ייפתח. ההתקנה תמשיך; יש להתקין אותו מהאתר של Microsoft." /SD IDOK
  ${EndIf}
  !insertmacro RemoveFiles
  SetOutPath "$INSTDIR"
  ; רשימת הגופנים שהמשתמש ערך נשארת בשדרוג
  File /r /x fonts.txt "${DIST}\*.*"
  SetOverwrite off
  File "${DIST}\fonts.txt"
  SetOverwrite on
  WriteUninstaller "$INSTDIR\Uninstall.exe"
  CreateShortcut "$SMPROGRAMS\${NAME}.lnk" "$INSTDIR\roshem-office.exe"
  CreateShortcut "$DESKTOP\${NAME}.lnk" "$INSTDIR\roshem-office.exe"
  ; מופיע ב"פתיחה באמצעות" של מסמכי Word, בלי לשנות את ברירת המחדל
  WriteRegStr HKCU "Software\Classes\${PROGID}" "" "מסמך Word"
  WriteRegStr HKCU "Software\Classes\${PROGID}" "FriendlyAppName" "${NAME}"
  WriteRegStr HKCU "Software\Classes\${PROGID}\shell\open" "FriendlyAppName" "${NAME}"
  WriteRegStr HKCU "Software\Classes\${PROGID}\shell\open\command" "" '"$INSTDIR\roshem-office.exe" "%1"'
  WriteRegStr HKCU "Software\Classes\.docx\OpenWithProgids" "${PROGID}" ""
  WriteRegStr HKCU "${UNINST}" "DisplayName" "${NAME}"
  WriteRegStr HKCU "${UNINST}" "DisplayVersion" "${VERSION}"
  WriteRegStr HKCU "${UNINST}" "DisplayIcon" "$INSTDIR\roshem-office.exe"
  WriteRegStr HKCU "${UNINST}" "UninstallString" '"$INSTDIR\Uninstall.exe"'
  WriteRegDWORD HKCU "${UNINST}" "NoModify" 1
  WriteRegDWORD HKCU "${UNINST}" "NoRepair" 1
  ${GetSize} "$INSTDIR" "/S=0K" $0 $1 $2
  WriteRegDWORD HKCU "${UNINST}" "EstimatedSize" $0
  System::Call 'shell32::SHChangeNotify(i 0x08000000, i 0, p 0, p 0)'
SectionEnd

Section "Uninstall"
  Call un.WaitClosed
  !insertmacro RemoveFiles
  Delete "$INSTDIR\fonts.txt"
  Delete "$INSTDIR\Uninstall.exe"
  RMDir "$INSTDIR"
  Delete "$SMPROGRAMS\${NAME}.lnk"
  Delete "$DESKTOP\${NAME}.lnk"
  DeleteRegKey HKCU "Software\Classes\${PROGID}"
  DeleteRegValue HKCU "Software\Classes\.docx\OpenWithProgids" "${PROGID}"
  DeleteRegKey HKCU "${UNINST}"
  System::Call 'shell32::SHChangeNotify(i 0x08000000, i 0, p 0, p 0)'
  ; המסמכים האחרונים והגיבויים, ב־%LOCALAPPDATA%\RoshemOffice, נשארים
SectionEnd
