# =====================================================================
#  THU TU TRIEN KHAI v67: deploy code v67, roi chay supabase-v67.sql trong Supabase > SQL Editor.
#  supabase-v67.sql CAN supabase-v66.sql DA CHAY TRUOC (dung lai has_perm, po_prefix).
#  Script nay KHONG chay SQL.
# =====================================================================
# Cai 3A CRM v67 - Dinh muc vat tu (BOM 1 cap) & Lenh chuyen doi / Tach-ghep:
#   - Dinh muc vat tu tren san pham (San pham > chi tiet SKU > Dinh muc vat tu), quyen sua = po.manage
#   - Kho hang > Chuyen doi / Tach-ghep: chenh lech 3 mau, giu cho CONVERSION, de xuat mua vat tu thieu (v66),
#     Thu kho xac nhan hoan thanh (khac nguoi tao), phieu XK / NK gan lenh, hang thao may, hao hut
#   - Tu don ban thieu hang: "Tao lenh chuyen doi", the trang thai lenh tren don
#   - May chu: supabase-v67.sql (trigger conversion_guard, has_perm them conversion.manage / stock.approve)
# Nhanh v67 noi tiep v66: tao tu origin/main neu main da co v66, neu chua thi tu origin/v66 (PR v67 se gom ca v66).
# Khong co bien moi truong moi, khong doi phien ban du lieu.
#
# Chay trong terminal VS Code:
#   powershell -ExecutionPolicy Bypass -File "$HOME\Downloads\cai-dat-v67.ps1" -Repo "$HOME\3A"
# Them -BoQuaBuild neu may nay chua co .env.local va build bao thieu bien moi truong (Vercel van build lai).
#
# An toan du lieu:
#  - Dung lai neu repo co thay doi chua commit (tru phan do chinh lan cai v67 truoc de lai, tren nhanh v67).
#  - Chi ghi de tep ma ban tren repo GIONG HET ban v66 (hoac da la ban v67). Tep nao da bi sua khac
#    (vd sua tay sau v66) thi dung lai, liet ke ra, KHONG ghi de gi ca.
#  - Kiem tra lai noi dung tung tep sau khi chep; loi o bat ky buoc nao thi dung, chua day gi len GitHub.
param(
  [string]$Zip = "$HOME\Downloads\3A-CRM-v67.zip",
  [string]$Repo = "$HOME\3A",
  [switch]$BoQuaBuild
)
$ErrorActionPreference = 'Stop'
$Branch = 'v67'
# Dau hieu da co v66: tep nay dung noi dung ban v66 (v67 khong sua tep nay)
$MarkPath = 'src/crm/modules/supply/purchase-form.tsx'
$MarkBlob = '5600080295060a8defaa4609d05aed9c4b91cb82'
function Check($msg) { if ($LASTEXITCODE -ne 0) { Write-Host "LOI: $msg (ma $LASTEXITCODE). Dung lai, chua day gi len GitHub." -ForegroundColor Red; exit 1 } }
function Fail($msg) { Write-Host "LOI: $msg" -ForegroundColor Red; exit 1 }

Write-Host "LUU Y: supabase-v67.sql chay SAU supabase-v66.sql (script nay khong chay SQL)." -ForegroundColor Yellow
if (-not (Test-Path $Zip)) { Fail "Khong thay file zip: $Zip" }
git --version | Out-Null
Check "chua cai Git (tai o git-scm.com)"
if (-not (Test-Path (Join-Path $Repo '.git'))) { Fail "$Repo khong phai repo git. Chay lai voi -Repo <thu muc repo 3A da clone tu GitHub>." }
Set-Location $Repo
Write-Host "Repo: $Repo" -ForegroundColor Cyan

$gname = git config user.name
$gmail = git config user.email
if (-not $gname -or -not $gmail) { Write-Host "LOI: Git tren may nay chua co ten / email. Chay 2 lenh sau roi chay lai script:" -ForegroundColor Red; Write-Host '  git config --global user.name "Ten cua ban"'; Write-Host '  git config --global user.email "email-github-cua-ban"'; exit 1 }

# ---- Giai nen va doc danh sach tep ----
$tmp = Join-Path $env:TEMP ("3a-v67-" + [guid]::NewGuid().ToString('N'))
Expand-Archive -Path $Zip -DestinationPath $tmp
$src = Join-Path $tmp '3A-CRM-v67'
$manifestPath = Join-Path $src 'manifest-v67.txt'
if (-not (Test-Path $manifestPath)) { Remove-Item -Recurse -Force $tmp; Fail "Zip khong dung ban v67 (thieu manifest-v67.txt)" }
$entries = @(Get-Content $manifestPath | Where-Object { $_ -and -not $_.StartsWith('#') } | ForEach-Object {
  $p = $_.Split('|'); [pscustomobject]@{ Path = $p[0]; Base = $p[1]; New = $p[2] }
})
foreach ($e in $entries) { if (-not (Test-Path (Join-Path $src $e.Path))) { Remove-Item -Recurse -Force $tmp; Fail "Zip thieu tep $($e.Path)" } }
Write-Host "Goi v67: $($entries.Count) tep." -ForegroundColor Cyan

# ---- Repo sach (hoac chi con dau vet cua lan cai v67 truoc) ----
$dirty = @(git status --porcelain)
Check "kiem tra trang thai repo"
if ($dirty.Count -gt 0) {
  $branchNow = (git rev-parse --abbrev-ref HEAD).Trim()
  $managed = @($entries | ForEach-Object { $_.Path })
  $paths = $dirty | ForEach-Object { (($_.Substring(3)) -replace '^.* -> ', '').Trim('"') }
  $other = @($paths | Where-Object { $managed -notcontains $_ -and $_ -notmatch '^package-lock\.json$' })
  if ($other.Count -gt 0 -or $branchNow -ne $Branch) {
    Write-Host "LOI: repo dang co thay doi chua commit:" -ForegroundColor Red; $dirty | Select-Object -First 15 | ForEach-Object { Write-Host "  $_" }
    Write-Host "Commit / cat (git stash) cac thay doi do roi chay lai." -ForegroundColor Yellow; Remove-Item -Recurse -Force $tmp; exit 1
  }
  Write-Host "Repo con thay doi tu lan cai v67 truoc (chi cac tep cua goi v67, nhanh v67): khoi phuc ve ban da commit roi cai lai." -ForegroundColor Yellow
  foreach ($e in $entries) {
    git rev-parse --verify --quiet "HEAD:$($e.Path)" | Out-Null
    if ($LASTEXITCODE -eq 0) { git checkout -- $e.Path; Check "khoi phuc $($e.Path)" } elseif (Test-Path $e.Path) { Remove-Item -Force $e.Path }
  }
}

git fetch origin
Check "lay ban moi tu GitHub (git fetch)"
# Goc cua nhanh v67: origin/main neu main da co v66; chua gop v66 thi noi tiep origin/v66
$BaseRef = $null
foreach ($ref in @('origin/main', 'origin/v66')) {
  git rev-parse --verify --quiet "$($ref):$MarkPath" | Out-Null
  if ($LASTEXITCODE -eq 0) {
    $b = (git rev-parse "$($ref):$MarkPath").Trim()
    if ($b -eq $MarkBlob) { $BaseRef = $ref; break }
  }
}
if (-not $BaseRef) { Remove-Item -Recurse -Force $tmp; Fail "Chua thay ban v66 tren GitHub (origin/main va origin/v66 deu chua co). Cai va day v66 truoc." }
if ($BaseRef -eq 'origin/v66') { Write-Host "main chua gop v66: tao v67 noi tiep nhanh v66 (Pull Request v67 se gom ca v66)." -ForegroundColor Yellow }
else { Write-Host "Goc: origin/main (da co v66)." -ForegroundColor Cyan }

git rev-parse --verify --quiet $Branch | Out-Null
if ($LASTEXITCODE -eq 0) {
  git checkout $Branch
  Check "chuyen sang nhanh $Branch"
  git ls-remote --exit-code --heads origin $Branch | Out-Null
  if ($LASTEXITCODE -eq 0) { git merge --ff-only "origin/$Branch"; Check "cap nhat nhanh $Branch tu GitHub (git merge --ff-only)" }
} else {
  git ls-remote --exit-code --heads origin $Branch | Out-Null
  if ($LASTEXITCODE -eq 0) { git checkout -b $Branch --track "origin/$Branch"; Check "lay nhanh $Branch tu GitHub" }
  else { git checkout --no-track -b $Branch $BaseRef; Check "tao nhanh $Branch tu $BaseRef" }
}

# ---- Chi ghi de tep chua bi sua so voi ban goc ----
$conflicts = @(); $todo = @(); $same = 0
foreach ($e in $entries) {
  $cur = (git rev-parse --verify --quiet "HEAD:$($e.Path)")
  if ($cur) { $cur = $cur.Trim() } else { $cur = '' }
  if ($cur -eq $e.New) { $same++ }
  elseif (($e.Base -eq 'NEW' -and -not $cur) -or ($cur -eq $e.Base)) { $todo += $e }
  else { $conflicts += $e.Path }
}
if ($conflicts.Count -gt 0) {
  Write-Host "LOI: cac tep sau tren nhanh $Branch da khac ban v66 va khac ban v67 (co the da sua tay). KHONG ghi de gi:" -ForegroundColor Red
  $conflicts | ForEach-Object { Write-Host "  $_" }
  Write-Host "Gui danh sach nay cho 3A de gop thu cong." -ForegroundColor Yellow
  Remove-Item -Recurse -Force $tmp; exit 1
}
Write-Host "Can chep $($todo.Count) tep; $same tep da la ban v67." -ForegroundColor Cyan

foreach ($e in $todo) {
  $dst = Join-Path $Repo $e.Path
  $dir = Split-Path $dst -Parent
  if (-not (Test-Path $dir)) { New-Item -ItemType Directory -Force $dir | Out-Null }
  Copy-Item -Force (Join-Path $src $e.Path) $dst
}
Remove-Item -Recurse -Force $tmp

# Kiem tra lai noi dung (git hash-object tinh theo cach git luu, khong phu thuoc CRLF/LF)
foreach ($e in $entries) {
  $h = (git hash-object -- $e.Path).Trim()
  Check "doc lai $($e.Path)"
  if ($h -ne $e.New) { Fail "Tep $($e.Path) sau khi chep khong dung noi dung goi v67 ($h). Chay lai script." }
}
Write-Host "Da chep va kiem tra du $($entries.Count) tep." -ForegroundColor Green

npm.cmd install --no-audit --no-fund
Check "npm install"
if ($BoQuaBuild) { Write-Host "Bo qua build thu (Vercel se build)." -ForegroundColor Yellow } else {
  npm.cmd run build
  Check "npm run build (neu bao thieu bien moi truong: chay lai voi -BoQuaBuild)"
}

foreach ($e in $entries) { git add -- $e.Path; Check "git add $($e.Path)" }
git add -- package.json package-lock.json
Check "git add package*.json"
git status --short
git diff --cached --quiet
if ($LASTEXITCODE -eq 0) { Write-Host "Khong co gi moi de commit (nhanh $Branch da la ban v67)." -ForegroundColor Yellow }
else {
  git commit -m "v67 (BOM & Lenh chuyen doi / Tach-ghep): dinh muc vat tu 1 cap tren san pham; lenh chuyen doi (chenh lech 3 mau, giu cho CONVERSION, de xuat mua vat tu thieu, Thu kho xac nhan hoan thanh, phieu XK / NK gan lenh, hang thao may, hao hut, gia von dich + gia binh quan goi y); tao lenh tu don ban thieu hang + the trang thai; an gia von theo quyen; logic thuan lib/domain/conversion.ts; supabase-v67.sql (conversion_guard)"
  Check "git commit"
}
git push -u origin $Branch
Check "git push"
Write-Host ""
Write-Host "Xong nhanh $Branch. Viec tiep theo:" -ForegroundColor Green
Write-Host "  1. Mo Pull Request tu nhanh $Branch vao main, xem ban Vercel Preview, gop vao main de deploy v67."
Write-Host "  2. Supabase > SQL Editor > chay supabase-v67.sql (CAN supabase-v66.sql da chay truoc)." -ForegroundColor Yellow
Write-Host "  3. San pham > chi tiet SKU > Dinh muc vat tu: nhap dinh muc cho cac ma can chuyen doi."
Write-Host "  4. Cai dat > Phan quyen > Kho hang > Lenh chuyen doi / tach-ghep: kiem tra ai duoc tao lenh."
