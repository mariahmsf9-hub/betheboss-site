param([switch]$Android,[ValidateSet('all','invite')][string]$Case='all')

$ref='hmpahntzlqtegfhqmgbq'
$raw=@(npx.cmd --offline supabase projects api-keys --remote=$ref --yes --output-format json 2>$null)
if($LASTEXITCODE -ne 0){throw 'Could not load staging credentials from the authenticated CLI'}
$ErrorActionPreference='Stop'
$doc=($raw -join [char]10) | ConvertFrom-Json
$keys=@($doc)
foreach($property in @('keys','data')){if($doc.PSObject.Properties.Name -contains $property){$keys=@($doc.$property)}}
$admin=($keys | Where-Object name -EQ service_role | Select-Object -First 1).api_key
$anon=($keys | Where-Object name -EQ anon | Select-Object -First 1).api_key
if(!$admin -or !$anon){throw 'Staging API key types unavailable'}
$base="https://$ref.supabase.co/auth/v1"
$prefix='btb-l035d-'+[guid]::NewGuid().ToString('N')
$initial="$prefix-initial@example.invalid";$newEmail="$prefix-updated@example.invalid";$invite="$prefix-invite@example.invalid"
$pwd=[guid]::NewGuid().ToString('N')+'Aa1!'
$changePwd=[guid]::NewGuid().ToString('N')+'Bb2!'
$invitePwd=[guid]::NewGuid().ToString('N')+'Cc3!'
$subjects=@{}
$sessions=[Collections.Generic.List[string]]::new()
function Api($method,$path,$body,$principal='public',$session){
 $head=if($principal -eq 'admin'){@{apikey=$admin;Authorization="Bearer $admin"}}else{@{apikey=$anon}}
 if($session){$head.Authorization="Bearer $session"}
 $req=@{Uri="$base/$path";Method=$method;Headers=$head;TimeoutSec=15}
 if($null -ne $body){$req.ContentType='application/json';$req.Body=$body|ConvertTo-Json -Compress -Depth 8}
 try{
  $reply=Invoke-WebRequest @req -UseBasicParsing
  $data=if($reply.Content){$reply.Content|ConvertFrom-Json}else{$null}
  [pscustomobject]@{status=[int]$reply.StatusCode;data=$data}
 }catch{
  $http=if($_.Exception.Response){[int]$_.Exception.Response.StatusCode}else{0}
  $code=''
  try{$e=$_.ErrorDetails.Message|ConvertFrom-Json;if($e.error_code -match '^[a-z_]+$'){$code=$e.error_code}}catch{}
  [pscustomobject]@{status=$http;code=$code;data=$null}
 }
}
function Must($condition,$label){if(!$condition){throw "FAILED: $label"}}
function Link($kind,$email,$linkPassword,$targetEmail){
 $body=@{type=$kind;email=$email;data=@{declared_age_years=24}}
 if($linkPassword){$body.password=$linkPassword}
 if($targetEmail){$body.new_email=$targetEmail}
 $link=Api POST 'admin/generate_link' $body admin
 Must ($link.status -eq 200) "generate $kind HTTP $($link.status)"
 if($kind -in @('signup','invite')){
  Must ($link.data.id -match '^[0-9a-f-]{36}$' -and $link.data.email -eq $email -and $email.StartsWith($prefix)) 'synthetic fixture identity'
  $subjects[$link.data.id]=$email
 }
 Must ($link.data.hashed_token -match '^[a-f0-9]{32,128}$') "token hash format $kind"
 if($kind -eq 'email_change_new'){
  $match=[regex]::Match(([uri]$link.data.action_link).Query,'(?:\?|&)token=([^&]+)')
  Must ($match.Success -and $match.Groups[1].Value -match '^[a-f0-9]{32,128}$') 'effective new-address token'
  return $match.Groups[1].Value
 }
 $link.data.hashed_token
}
function Validate($type,$hash) {
 $out=Api POST 'verify' @{type=$type;token_hash=$hash}
 if($out.data.access_token){$sessions.Add($out.data.access_token)}
 $out
}

try {
 if($Case -eq 'invite'){
  $cases=@(@{path='convite';proof=(Link invite $invite);expect='Senha salva';type='invite';password=$invitePwd})
 }else{
 $recoveryOwner="$prefix-recovery@example.invalid"
 $changeOwner="$prefix-change@example.invalid"
 foreach($email in @($recoveryOwner,$changeOwner)){
  $proof=Link signup $email $pwd
  $verified=Validate signup $proof
  Must ($verified.status -eq 200 -and $verified.data.user.email -eq $email) 'synthetic setup'
 }
 $cases=@(
  @{path='confirmacao';proof=(Link signup $initial $pwd);expect='Cadastro confirmado';type='signup'},
  @{path='recuperacao';proof=(Link recovery $recoveryOwner);expect='Senha salva';type='recovery';password=$changePwd},
  @{path='alteracao-email';proof=(Link email_change_current $changeOwner $null $newEmail);expect='outro endereço';type='email_change';partial=$true},
  @{path='alteracao-email';proof=(Link email_change_new $changeOwner $null $newEmail);expect='Alteração confirmada';type='email_change'},
  @{path='convite';proof=(Link invite $invite);expect='Senha salva';type='invite';password=$invitePwd}
 )
 }
 $env:BTB_L035D_CASES=ConvertTo-Json -InputObject $cases -Depth 5 -Compress
 if($Android){$env:BTB_L035D_ANDROID='1'}
 $env:BTB_PLAYWRIGHT_MODULE=Join-Path $env:LOCALAPPDATA 'npm-cache/_npx/e41f203b7505f1fb/node_modules/playwright'
 node preparacao-l03/test-auth-https.mjs
 Must ($LASTEXITCODE -eq 0) 'HTTPS browser scenario'

 if($Case -eq 'all'){
 $logged=Api POST 'token?grant_type=password' @{email=$recoveryOwner;password=$changePwd}
 Must ($logged.status -eq 200 -and $logged.data.user.email -eq $recoveryOwner) 'new recovery password'
 $sessions.Add($logged.data.access_token)
 }
 $inv=Api POST 'token?grant_type=password' @{email=$invite;password=$invitePwd}
 Must ($inv.status -eq 200 -and $inv.data.user.email -eq $invite) 'new invite password'
 $sessions.Add($inv.data.access_token)
 if($Case -eq 'all'){
 $post=Api POST 'token?grant_type=password' @{email=$newEmail;password=$pwd}
 Must ($post.status -eq 200 -and $post.data.user.email -eq $newEmail) 'email change persisted'
 $sessions.Add($post.data.access_token)
 }
 if($Case -eq 'all'){'PASS: Auth logins verified after recovery, invite and change'}else{'PASS: Auth login verified after invite'}
}finally{
 Remove-Item Env:BTB_L035D_CASES,Env:BTB_L035D_ANDROID -ErrorAction SilentlyContinue
 foreach($session in $sessions){$null=Api POST 'logout?scope=local' $null public $session}
 foreach($id in $subjects.Keys){
  $check=Api GET "admin/users/$id" $null admin
  if($check.status -eq 200 -and $check.data.id -eq $id -and $check.data.email.StartsWith($prefix)){
   $deleted=Api DELETE "admin/users/$id" $null admin
   if($deleted.status -notin @(200,204)){Write-Output "Synthetic fixture cleanup required for $id";exit 4}
   "Synthetic Auth fixture removed"
  }elseif($check.status -ne 404){Write-Output "Synthetic fixture cleanup could not be verified for $id";exit 4}
 }
}
