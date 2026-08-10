require("dotenv").config();

const SibApiV3Sdk = require("sib-api-v3-sdk");

const defaultClient = SibApiV3Sdk.ApiClient.instance;
const apiKey = defaultClient.authentications["api-key"];
apiKey.apiKey = process.env.BREVO_API_KEY;

const apiInstance = new SibApiV3Sdk.TransactionalEmailsApi();

module.exports.sendOTP = async (email, otp) => {
    try {
        const htmlTemplate = `
        <!DOCTYPE html>
        <html>
        <head>
            <meta charset="utf-8">
            <meta name="viewport" content="width=device-width, initial-scale=1.0">
            <title>OTP Verification - NivasZone</title>
        </head>
        <body style="margin:0; padding:0; background-color:#f4f6f9; font-family:'Segoe UI', Tahoma, Geneva, Verdana, sans-serif;">
            <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#f4f6f9; padding:40px 0;">
                <tr>
                    <td align="center">
                        <table role="presentation" width="100%" style="max-width:520px; background-color:#ffffff; border-radius:16px; overflow:hidden; box-shadow:0 10px 30px rgba(0,0,0,0.08); border:1px solid #eaedf2;" cellspacing="0" cellpadding="0">
                            <!-- HEADER -->
                            <tr>
                                <td style="background: linear-gradient(135deg, #fe375f 0%, #c7003c 100%); padding:32px 40px; text-align:center;">
                                    <h1 style="color:#ffffff; margin:0; font-size:26px; font-weight:800; letter-spacing:-0.5px;">NivasZone</h1>
                                    <p style="color:rgba(255,255,255,0.85); margin:6px 0 0 0; font-size:14px; font-weight:500;">Security Verification Code</p>
                                </td>
                            </tr>
                            
                            <!-- CONTENT -->
                            <tr>
                                <td style="padding:36px 40px; text-align:center;">
                                    <p style="color:#4a5568; font-size:15px; line-height:1.6; margin:0 0 24px 0;">
                                        Hello 👋<br>
                                        Use the verification code below to complete your authentication process.
                                    </p>
                                    
                                    <!-- OTP BOX -->
                                    <div style="background-color:#f8fafc; border:2px dashed #fe375f; border-radius:12px; padding:20px; display:inline-block; margin:0 0 24px 0; width:80%;">
                                        <span style="font-family:'Courier New', monospace; font-size:36px; font-weight:800; color:#fe375f; letter-spacing:8px; display:block;">${otp}</span>
                                    </div>
                                    
                                    <p style="color:#718096; font-size:13px; margin:0 0 24px 0;">
                                        ⏱️ This code is valid for <strong>60 seconds</strong>. Please do not share this OTP with anyone.
                                    </p>
                                    
                                    <hr style="border:none; border-top:1px solid #edf2f7; margin:24px 0;">
                                    
                                    <p style="color:#a0aec0; font-size:12px; margin:0;">
                                        If you did not request this code, please ignore this email or contact support.
                                    </p>
                                </td>
                            </tr>
                            
                            <!-- FOOTER -->
                            <tr>
                                <td style="background-color:#f8fafc; padding:20px 40px; text-align:center; border-top:1px solid #edf2f7;">
                                    <p style="color:#a0aec0; font-size:12px; margin:0;">
                                        &copy; ${new Date().getFullYear()} NivasZone Inc. All rights reserved.
                                    </p>
                                </td>
                            </tr>
                        </table>
                    </td>
                </tr>
            </table>
        </body>
        </html>
        `;

        const sendSmtpEmail = {
            sender: {
                email: "nutannmiet@gmail.com",
                name: "NivasZone Security"
            },
            to: [{ email: email }],
            subject: `${otp} is your NivasZone Verification Code`,
            htmlContent: htmlTemplate
        };

        await apiInstance.sendTransacEmail(sendSmtpEmail);
        console.log("✅ Beautiful OTP Email Sent");

    } catch (err) {
        console.log("❌ Email Error:", err);
    }
};