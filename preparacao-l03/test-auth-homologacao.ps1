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
$prefix='btb-l035c-'+[guid]::NewGuid().ToString('N')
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
try{
 $signupHash=Link signup $initial $pwd
 $created=Validate signup $signupHash
 Must ($created.status -eq 200 -and $created.data.access_token -and $created.data.user.email_confirmed_at) 'signup confirmation'
 $again=Validate signup $signupHash
 Must ($again.status -ge 400) 'signup link reuse'
 $invalid=Validate recovery ('0'*64)
 Must ($invalid.status -ge 400 -and $invalid.status -lt 500) 'invalid link'
 "PASS signup, reuse rejected HTTP $($again.status), invalid rejected HTTP $($invalid.status)"

 $hash=Link recovery $initial
 $recovery=Validate recovery $hash
 Must ($recovery.status -eq 200 -and $recovery.data.access_token) 'recovery verification'
 $saved=Api PUT 'user' @{password=$changePwd} public $recovery.data.access_token
 Must ($saved.status -eq 200 -and $saved.data.id -eq $created.data.user.id) 'password update'
 $login=Api POST 'token?grant_type=password' @{email=$initial;password=$changePwd}
 Must ($login.status -eq 200 -and $login.data.user.id -eq $created.data.user.id) 'new password login'
 if($login.data.access_token){$sessions.Add($login.data.access_token)}
 'PASS recovery, password update and login with the new password'

 $id=$created.data.user.id
 $expiredHash=Link recovery $initial
 $sql="update auth.users set recovery_sent_at=now()-interval '7 days' where id='$id'::uuid and email='$initial' returning (recovery_sent_at < now()-interval '6 days') as fixture_expired;"
 $ErrorActionPreference='Continue'
 $output=@(npx.cmd --offline supabase db query --remote=$ref --yes --output-format json $sql 2>$null)
 $statusCode=$LASTEXITCODE
 $ErrorActionPreference='Stop'
 Must ($statusCode -eq 0 -and (($output -join '') -match '"fixture_expired":\s*true')) 'expiration fixture'
 $expired=Validate recovery $expiredHash
 Must ($expired.status -ge 400 -and $expired.status -lt 500) 'expired token rejected'
 "PASS expired recovery rejected HTTP $($expired.status)"

 $inviteHash=Link invite $invite
 $invited=Validate invite $inviteHash
 Must ($invited.status -eq 200 -and $invited.data.access_token) 'invite verification'
 $inviteSave=Api PUT 'user' @{password=$invitePwd} public $invited.data.access_token
 Must ($inviteSave.status -eq 200 -and $inviteSave.data.email -eq $invite) 'invite password setup'
 'PASS invite confirmation and initial password'

 $currentHash=Link email_change_current $initial $null $newEmail
 $newHash=Link email_change_new $initial $null $newEmail
 $first=Validate email_change $currentHash
 Must ($first.status -eq 200 -and !$first.data.access_token -and $first.data.msg) "email change first proof HTTP $($first.status)"
 $second=Validate email_change $newHash
 Must ($second.status -eq 200 -and $second.data.access_token -and $second.data.user.email -eq $newEmail) "email change second proof HTTP $($second.status)"
 "PASS email change with both addresses"
}finally{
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
