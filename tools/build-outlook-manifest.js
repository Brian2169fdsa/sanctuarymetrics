/* Writes out/outlook-signature-manifest.xml, the file a Microsoft 365 admin
   uploads. It holds the add-in key, so out/ is never committed.
     SIGNATURE_ADDIN_KEY=… node tools/build-outlook-manifest.js            */
const fs = require('fs');
const path = require('path');
const key = process.env.SIGNATURE_ADDIN_KEY || '';
if (!/^[A-Za-z0-9]{32,}$/.test(key)) { console.error('Set SIGNATURE_ADDIN_KEY: 32 or more letters and numbers.'); process.exit(1); }
const site = (process.env.SITE_URL || 'https://sanctuarymetrics.vercel.app').replace(/\/+$/, '');
const base = site + '/outlook/' + key;
const launch = '<ExtensionPoint xsi:type="LaunchEvent"><LaunchEvents><LaunchEvent Type="OnNewMessageCompose" FunctionName="onNewMessageComposeHandler"/></LaunchEvents><SourceLocation resid="Page.Url"/></ExtensionPoint>';
const xml = `<?xml version="1.0" encoding="UTF-8"?>
<OfficeApp xmlns="http://schemas.microsoft.com/office/appforoffice/1.1" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xmlns:bt="http://schemas.microsoft.com/office/officeappbasictypes/1.0" xmlns:mailappor="http://schemas.microsoft.com/office/mailappversionoverrides/1.0" xsi:type="MailApp">
  <Id>6f0c2b1e-8a4d-4c57-9b3e-2d7a51c4e8f6</Id>
  <Version>1.0.0.0</Version>
  <ProviderName>Sanctuary Recovery Centers</ProviderName>
  <DefaultLocale>en-US</DefaultLocale>
  <DisplayName DefaultValue="Sanctuary Signature"/>
  <Description DefaultValue="Adds the company email signature when you start a new email or reply."/>
  <IconUrl DefaultValue="${site}/outlook/icon-64.png"/>
  <HighResolutionIconUrl DefaultValue="${site}/outlook/icon-128.png"/>
  <SupportUrl DefaultValue="${site}/login.html"/>
  <AppDomains><AppDomain>${site}</AppDomain></AppDomains>
  <Hosts><Host Name="Mailbox"/></Hosts>
  <Requirements><Sets><Set Name="Mailbox" MinVersion="1.5"/></Sets></Requirements>
  <FormSettings>
    <Form xsi:type="ItemRead"><DesktopSettings><SourceLocation DefaultValue="${base}/launchevent.html"/><RequestedHeight>250</RequestedHeight></DesktopSettings></Form>
  </FormSettings>
  <Permissions>ReadWriteItem</Permissions>
  <Rule xsi:type="RuleCollection" Mode="Or"><Rule xsi:type="ItemIs" ItemType="Message" FormType="Read"/></Rule>
  <DisableEntityHighlighting>false</DisableEntityHighlighting>
  <VersionOverrides xmlns="http://schemas.microsoft.com/office/mailappversionoverrides" xsi:type="VersionOverridesV1_0">
    <VersionOverrides xmlns="http://schemas.microsoft.com/office/mailappversionoverrides/1.1" xsi:type="VersionOverridesV1_1">
      <Requirements><bt:Sets DefaultMinVersion="1.5"><bt:Set Name="Mailbox"/></bt:Sets></Requirements>
      <Hosts>
        <Host xsi:type="MailHost">
          <Runtimes>
            <Runtime resid="Page.Url"><Override type="javascript" resid="Js.Url"/></Runtime>
          </Runtimes>
          <DesktopFormFactor>
            <FunctionFile resid="Page.Url"/>
            <ExtensionPoint xsi:type="MessageComposeCommandSurface">
              <OfficeTab id="TabDefault">
                <Group id="sigGroup">
                  <Label resid="Group.Label"/>
                  <Control xsi:type="Button" id="sigButton">
                    <Label resid="Button.Label"/>
                    <Supertip><Title resid="Button.Label"/><Description resid="Button.Tip"/></Supertip>
                    <Icon><bt:Image size="16" resid="Icon.16"/><bt:Image size="32" resid="Icon.32"/><bt:Image size="80" resid="Icon.80"/></Icon>
                    <Action xsi:type="ExecuteFunction"><FunctionName>onNewMessageComposeHandler</FunctionName></Action>
                  </Control>
                </Group>
              </OfficeTab>
            </ExtensionPoint>
            ${launch}
          </DesktopFormFactor>
          <MobileFormFactor>${launch}</MobileFormFactor>
        </Host>
      </Hosts>
      <Resources>
        <bt:Images>
          <bt:Image id="Icon.16" DefaultValue="${site}/outlook/icon-64.png"/>
          <bt:Image id="Icon.32" DefaultValue="${site}/outlook/icon-64.png"/>
          <bt:Image id="Icon.80" DefaultValue="${site}/outlook/icon-128.png"/>
        </bt:Images>
        <bt:Urls>
          <bt:Url id="Page.Url" DefaultValue="${base}/launchevent.html"/>
          <bt:Url id="Js.Url" DefaultValue="${base}/launchevent.js"/>
        </bt:Urls>
        <bt:ShortStrings>
          <bt:String id="Group.Label" DefaultValue="Sanctuary"/>
          <bt:String id="Button.Label" DefaultValue="Company signature"/>
        </bt:ShortStrings>
        <bt:LongStrings>
          <bt:String id="Button.Tip" DefaultValue="Puts the company signature in this email if it isn't there already."/>
        </bt:LongStrings>
      </Resources>
    </VersionOverrides>
  </VersionOverrides>
</OfficeApp>
`;
const out = path.join(__dirname, '..', 'out');
fs.mkdirSync(out, { recursive: true });
fs.writeFileSync(path.join(out, 'outlook-signature-manifest.xml'), xml.replace(/ xmlns:mailappor="[^"]*"/, ''));
console.log('Wrote out/outlook-signature-manifest.xml');
