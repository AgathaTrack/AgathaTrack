import 'dart:async';

import 'package:flutter/foundation.dart';
import 'package:flutter/widgets.dart';
import 'package:flutter_localizations/flutter_localizations.dart';
import 'package:intl/intl.dart' as intl;

import 'app_localizations_en.dart';
import 'app_localizations_fr.dart';

// ignore_for_file: type=lint

/// Callers can lookup localized strings with an instance of AppLocalizations
/// returned by `AppLocalizations.of(context)`.
///
/// Applications need to include `AppLocalizations.delegate()` in their app's
/// `localizationDelegates` list, and the locales they support in the app's
/// `supportedLocales` list. For example:
///
/// ```dart
/// import 'l10n/app_localizations.dart';
///
/// return MaterialApp(
///   localizationsDelegates: AppLocalizations.localizationsDelegates,
///   supportedLocales: AppLocalizations.supportedLocales,
///   home: MyApplicationHome(),
/// );
/// ```
///
/// ## Update pubspec.yaml
///
/// Please make sure to update your pubspec.yaml to include the following
/// packages:
///
/// ```yaml
/// dependencies:
///   # Internationalization support.
///   flutter_localizations:
///     sdk: flutter
///   intl: any # Use the pinned version from flutter_localizations
///
///   # Rest of dependencies
/// ```
///
/// ## iOS Applications
///
/// iOS applications define key application metadata, including supported
/// locales, in an Info.plist file that is built into the application bundle.
/// To configure the locales supported by your app, you’ll need to edit this
/// file.
///
/// First, open your project’s ios/Runner.xcworkspace Xcode workspace file.
/// Then, in the Project Navigator, open the Info.plist file under the Runner
/// project’s Runner folder.
///
/// Next, select the Information Property List item, select Add Item from the
/// Editor menu, then select Localizations from the pop-up menu.
///
/// Select and expand the newly-created Localizations item then, for each
/// locale your application supports, add a new item and select the locale
/// you wish to add from the pop-up menu in the Value field. This list should
/// be consistent with the languages listed in the AppLocalizations.supportedLocales
/// property.
abstract class AppLocalizations {
  AppLocalizations(String locale)
    : localeName = intl.Intl.canonicalizedLocale(locale.toString());

  final String localeName;

  static AppLocalizations? of(BuildContext context) {
    return Localizations.of<AppLocalizations>(context, AppLocalizations);
  }

  static const LocalizationsDelegate<AppLocalizations> delegate =
      _AppLocalizationsDelegate();

  /// A list of this localizations delegate along with the default localizations
  /// delegates.
  ///
  /// Returns a list of localizations delegates containing this delegate along with
  /// GlobalMaterialLocalizations.delegate, GlobalCupertinoLocalizations.delegate,
  /// and GlobalWidgetsLocalizations.delegate.
  ///
  /// Additional delegates can be added by appending to this list in
  /// MaterialApp. This list does not have to be used at all if a custom list
  /// of delegates is preferred or required.
  static const List<LocalizationsDelegate<dynamic>> localizationsDelegates =
      <LocalizationsDelegate<dynamic>>[
        delegate,
        GlobalMaterialLocalizations.delegate,
        GlobalCupertinoLocalizations.delegate,
        GlobalWidgetsLocalizations.delegate,
      ];

  /// A list of this localizations delegate's supported locales.
  static const List<Locale> supportedLocales = <Locale>[
    Locale('en'),
    Locale('fr'),
  ];

  /// No description provided for @appTitle.
  ///
  /// In en, this message translates to:
  /// **'AgathaTrack'**
  String get appTitle;

  /// No description provided for @agathaCheckLogo.
  ///
  /// In en, this message translates to:
  /// **'AgathaTrack logo'**
  String get agathaCheckLogo;

  /// No description provided for @appTagline.
  ///
  /// In en, this message translates to:
  /// **'AgathaTrack keeps your pet\'s care organised — at home and with the people you trust.'**
  String get appTagline;

  /// No description provided for @appDescription.
  ///
  /// In en, this message translates to:
  /// **'Track vet visits, medications, weight, and daily care in one calm dashboard. Keep people, pets, and next steps connected wherever care happens.'**
  String get appDescription;

  /// No description provided for @appCta.
  ///
  /// In en, this message translates to:
  /// **'Log in to pick up where you left off, or create a free account to start keeping your pet\'s health history safe and accessible anytime.'**
  String get appCta;

  /// No description provided for @landingDeskEyebrow.
  ///
  /// In en, this message translates to:
  /// **'Care coordination, thoughtfully kept.'**
  String get landingDeskEyebrow;

  /// No description provided for @landingDeskHeadline.
  ///
  /// In en, this message translates to:
  /// **'Keep care close.\nKeep everyone ready.'**
  String get landingDeskHeadline;

  /// No description provided for @landingDeskBody.
  ///
  /// In en, this message translates to:
  /// **'A calm, shared record for daily care, appointments, and every handover in between.'**
  String get landingDeskBody;

  /// No description provided for @landingDeskPromiseAtAGlance.
  ///
  /// In en, this message translates to:
  /// **'Today at a glance'**
  String get landingDeskPromiseAtAGlance;

  /// No description provided for @landingDeskPromiseHandovers.
  ///
  /// In en, this message translates to:
  /// **'Clear handovers'**
  String get landingDeskPromiseHandovers;

  /// No description provided for @landingDeskPromisePrivate.
  ///
  /// In en, this message translates to:
  /// **'Private by design'**
  String get landingDeskPromisePrivate;

  /// No description provided for @landingDeskCareNote.
  ///
  /// In en, this message translates to:
  /// **'Made for the caring arrangements that change around every pet.'**
  String get landingDeskCareNote;

  /// No description provided for @landingDeskWelcomeBack.
  ///
  /// In en, this message translates to:
  /// **'Welcome back.'**
  String get landingDeskWelcomeBack;

  /// No description provided for @landingDeskWelcomeBackBody.
  ///
  /// In en, this message translates to:
  /// **'Open your care desk and pick up where you left off.'**
  String get landingDeskWelcomeBackBody;

  /// No description provided for @landingDeskCreateHeading.
  ///
  /// In en, this message translates to:
  /// **'Create your care desk.'**
  String get landingDeskCreateHeading;

  /// No description provided for @landingDeskCreateBody.
  ///
  /// In en, this message translates to:
  /// **'Keep the people and information around each pet connected.'**
  String get landingDeskCreateBody;

  /// No description provided for @landingPetCarePathSummary.
  ///
  /// In en, this message translates to:
  /// **'For pet parents and foster carers'**
  String get landingPetCarePathSummary;

  /// No description provided for @landingPetCarePathExpandCta.
  ///
  /// In en, this message translates to:
  /// **'See how it works'**
  String get landingPetCarePathExpandCta;

  /// No description provided for @landingPetCarePathCollapseCta.
  ///
  /// In en, this message translates to:
  /// **'Show less'**
  String get landingPetCarePathCollapseCta;

  /// No description provided for @landingPetCarePathDetail.
  ///
  /// In en, this message translates to:
  /// **'Track vet visits, medications, weight, and daily care in one place. Coordinate with your household and keep every pet\'s health history safe.'**
  String get landingPetCarePathDetail;

  /// No description provided for @landingOrgPathSummary.
  ///
  /// In en, this message translates to:
  /// **'For shelters, rescues, and care teams'**
  String get landingOrgPathSummary;

  /// No description provided for @landingOrgPathExpandCta.
  ///
  /// In en, this message translates to:
  /// **'See organisation features'**
  String get landingOrgPathExpandCta;

  /// No description provided for @landingOrgPathCollapseCta.
  ///
  /// In en, this message translates to:
  /// **'Show less'**
  String get landingOrgPathCollapseCta;

  /// No description provided for @landingOrgPathDetail.
  ///
  /// In en, this message translates to:
  /// **'Manage inventory pets, coordinate staff and volunteers, and share care records across your organisation.'**
  String get landingOrgPathDetail;

  /// No description provided for @landingPathScrollCta.
  ///
  /// In en, this message translates to:
  /// **'Learn more'**
  String get landingPathScrollCta;

  /// No description provided for @landingPetParentsSectionTitle.
  ///
  /// In en, this message translates to:
  /// **'Pet parents and foster carers'**
  String get landingPetParentsSectionTitle;

  /// No description provided for @landingPetParentsSectionBody.
  ///
  /// In en, this message translates to:
  /// **'Track vet visits, medications, weight, and daily care in one calm dashboard. Coordinate with your household and keep every pet\'s health history safe. Screenshots and walkthrough copy coming soon.'**
  String get landingPetParentsSectionBody;

  /// No description provided for @landingCharitiesSectionTitle.
  ///
  /// In en, this message translates to:
  /// **'Shelters, rescues, and care teams'**
  String get landingCharitiesSectionTitle;

  /// No description provided for @landingCharitiesSectionBody.
  ///
  /// In en, this message translates to:
  /// **'Manage inventory pets, coordinate staff and volunteers, and share care records across your organisation. Product screenshots and case studies will be added here.'**
  String get landingCharitiesSectionBody;

  /// No description provided for @landingScreenshotPlaceholder.
  ///
  /// In en, this message translates to:
  /// **'Screenshot coming soon'**
  String get landingScreenshotPlaceholder;

  /// No description provided for @signIn.
  ///
  /// In en, this message translates to:
  /// **'Sign in'**
  String get signIn;

  /// No description provided for @signUp.
  ///
  /// In en, this message translates to:
  /// **'Sign Up'**
  String get signUp;

  /// No description provided for @createAccount.
  ///
  /// In en, this message translates to:
  /// **'Create account'**
  String get createAccount;

  /// No description provided for @signInToAccount.
  ///
  /// In en, this message translates to:
  /// **'Sign in to your account'**
  String get signInToAccount;

  /// No description provided for @signInWithPasswordManager.
  ///
  /// In en, this message translates to:
  /// **'Sign in with password manager'**
  String get signInWithPasswordManager;

  /// No description provided for @createYourAccount.
  ///
  /// In en, this message translates to:
  /// **'Create your account'**
  String get createYourAccount;

  /// No description provided for @dontHaveAccount.
  ///
  /// In en, this message translates to:
  /// **'Don\'t have an account?'**
  String get dontHaveAccount;

  /// No description provided for @alreadyHaveAccount.
  ///
  /// In en, this message translates to:
  /// **'Already have an account?'**
  String get alreadyHaveAccount;

  /// No description provided for @email.
  ///
  /// In en, this message translates to:
  /// **'Email'**
  String get email;

  /// No description provided for @password.
  ///
  /// In en, this message translates to:
  /// **'Password'**
  String get password;

  /// No description provided for @name.
  ///
  /// In en, this message translates to:
  /// **'Name'**
  String get name;

  /// No description provided for @confirmPassword.
  ///
  /// In en, this message translates to:
  /// **'Confirm Password'**
  String get confirmPassword;

  /// No description provided for @showPassword.
  ///
  /// In en, this message translates to:
  /// **'Show password'**
  String get showPassword;

  /// No description provided for @hidePassword.
  ///
  /// In en, this message translates to:
  /// **'Hide password'**
  String get hidePassword;

  /// No description provided for @emailRequired.
  ///
  /// In en, this message translates to:
  /// **'Email is required'**
  String get emailRequired;

  /// No description provided for @enterValidEmail.
  ///
  /// In en, this message translates to:
  /// **'Enter a valid email'**
  String get enterValidEmail;

  /// No description provided for @passwordRequired.
  ///
  /// In en, this message translates to:
  /// **'Password is required'**
  String get passwordRequired;

  /// No description provided for @atLeast6Characters.
  ///
  /// In en, this message translates to:
  /// **'At least 6 characters'**
  String get atLeast6Characters;

  /// No description provided for @passwordsDoNotMatch.
  ///
  /// In en, this message translates to:
  /// **'Passwords do not match'**
  String get passwordsDoNotMatch;

  /// No description provided for @forgotPassword.
  ///
  /// In en, this message translates to:
  /// **'Forgot Password?'**
  String get forgotPassword;

  /// No description provided for @logOut.
  ///
  /// In en, this message translates to:
  /// **'Log Out'**
  String get logOut;

  /// No description provided for @resetPassword.
  ///
  /// In en, this message translates to:
  /// **'Reset Password'**
  String get resetPassword;

  /// No description provided for @forgotPasswordTitle.
  ///
  /// In en, this message translates to:
  /// **'Forgot Password'**
  String get forgotPasswordTitle;

  /// No description provided for @enterResetCode.
  ///
  /// In en, this message translates to:
  /// **'Enter Reset Code'**
  String get enterResetCode;

  /// No description provided for @enterResetCodeInstructions.
  ///
  /// In en, this message translates to:
  /// **'Enter the 6-digit code and your new password.'**
  String get enterResetCodeInstructions;

  /// No description provided for @forgotPasswordInstructions.
  ///
  /// In en, this message translates to:
  /// **'Enter your email address and we\'ll send you a code to reset your password.'**
  String get forgotPasswordInstructions;

  /// No description provided for @resetCodeSentMessage.
  ///
  /// In en, this message translates to:
  /// **'If an account with that email exists, a reset code has been sent. Check your email.'**
  String get resetCodeSentMessage;

  /// No description provided for @sendResetCode.
  ///
  /// In en, this message translates to:
  /// **'Send Reset Code'**
  String get sendResetCode;

  /// No description provided for @resetCode.
  ///
  /// In en, this message translates to:
  /// **'Reset Code'**
  String get resetCode;

  /// No description provided for @sixDigitCode.
  ///
  /// In en, this message translates to:
  /// **'6-digit code'**
  String get sixDigitCode;

  /// No description provided for @codeRequired.
  ///
  /// In en, this message translates to:
  /// **'Code is required'**
  String get codeRequired;

  /// No description provided for @enterSixDigitCode.
  ///
  /// In en, this message translates to:
  /// **'Enter the 6-digit code'**
  String get enterSixDigitCode;

  /// No description provided for @newPassword.
  ///
  /// In en, this message translates to:
  /// **'New Password'**
  String get newPassword;

  /// No description provided for @useDifferentEmail.
  ///
  /// In en, this message translates to:
  /// **'Use a different email'**
  String get useDifferentEmail;

  /// No description provided for @passwordResetTitle.
  ///
  /// In en, this message translates to:
  /// **'Password Reset'**
  String get passwordResetTitle;

  /// No description provided for @backToSignIn.
  ///
  /// In en, this message translates to:
  /// **'Back to sign in'**
  String get backToSignIn;

  /// No description provided for @myDetails.
  ///
  /// In en, this message translates to:
  /// **'My Details'**
  String get myDetails;

  /// No description provided for @notLoggedIn.
  ///
  /// In en, this message translates to:
  /// **'Not logged in'**
  String get notLoggedIn;

  /// No description provided for @editProfile.
  ///
  /// In en, this message translates to:
  /// **'Edit profile'**
  String get editProfile;

  /// No description provided for @subscription.
  ///
  /// In en, this message translates to:
  /// **'Subscription'**
  String get subscription;

  /// No description provided for @managePlan.
  ///
  /// In en, this message translates to:
  /// **'Manage your plan'**
  String get managePlan;

  /// No description provided for @changePassword.
  ///
  /// In en, this message translates to:
  /// **'Change Password'**
  String get changePassword;

  /// No description provided for @currentPassword.
  ///
  /// In en, this message translates to:
  /// **'Current Password'**
  String get currentPassword;

  /// No description provided for @showCurrentPassword.
  ///
  /// In en, this message translates to:
  /// **'Show current password'**
  String get showCurrentPassword;

  /// No description provided for @hideCurrentPassword.
  ///
  /// In en, this message translates to:
  /// **'Hide current password'**
  String get hideCurrentPassword;

  /// No description provided for @currentPasswordRequired.
  ///
  /// In en, this message translates to:
  /// **'Current password is required'**
  String get currentPasswordRequired;

  /// No description provided for @showNewPassword.
  ///
  /// In en, this message translates to:
  /// **'Show new password'**
  String get showNewPassword;

  /// No description provided for @hideNewPassword.
  ///
  /// In en, this message translates to:
  /// **'Hide new password'**
  String get hideNewPassword;

  /// No description provided for @newPasswordRequired.
  ///
  /// In en, this message translates to:
  /// **'New password is required'**
  String get newPasswordRequired;

  /// No description provided for @confirmNewPassword.
  ///
  /// In en, this message translates to:
  /// **'Confirm New Password'**
  String get confirmNewPassword;

  /// No description provided for @detailsVisibleToShared.
  ///
  /// In en, this message translates to:
  /// **'These details are visible to people you share pets with'**
  String get detailsVisibleToShared;

  /// No description provided for @profileUpdated.
  ///
  /// In en, this message translates to:
  /// **'Profile updated'**
  String get profileUpdated;

  /// No description provided for @failedToPickPhoto.
  ///
  /// In en, this message translates to:
  /// **'Failed to pick photo: {error}'**
  String failedToPickPhoto(String error);

  /// No description provided for @failedToSave.
  ///
  /// In en, this message translates to:
  /// **'Failed to save: {error}'**
  String failedToSave(String error);

  /// No description provided for @petGuardian.
  ///
  /// In en, this message translates to:
  /// **'Pet carer'**
  String get petGuardian;

  /// No description provided for @professionalMultiPet.
  ///
  /// In en, this message translates to:
  /// **'Professional Multi Pet'**
  String get professionalMultiPet;

  /// No description provided for @categoryLabel.
  ///
  /// In en, this message translates to:
  /// **'Category: {category}'**
  String categoryLabel(String category);

  /// No description provided for @firstName.
  ///
  /// In en, this message translates to:
  /// **'First Name'**
  String get firstName;

  /// No description provided for @lastName.
  ///
  /// In en, this message translates to:
  /// **'Last Name'**
  String get lastName;

  /// No description provided for @bio.
  ///
  /// In en, this message translates to:
  /// **'Bio'**
  String get bio;

  /// No description provided for @category.
  ///
  /// In en, this message translates to:
  /// **'Category'**
  String get category;

  /// No description provided for @save.
  ///
  /// In en, this message translates to:
  /// **'Save'**
  String get save;

  /// No description provided for @cancel.
  ///
  /// In en, this message translates to:
  /// **'Cancel'**
  String get cancel;

  /// No description provided for @delete.
  ///
  /// In en, this message translates to:
  /// **'Delete'**
  String get delete;

  /// No description provided for @edit.
  ///
  /// In en, this message translates to:
  /// **'Edit'**
  String get edit;

  /// No description provided for @close.
  ///
  /// In en, this message translates to:
  /// **'Close'**
  String get close;

  /// No description provided for @retry.
  ///
  /// In en, this message translates to:
  /// **'Retry'**
  String get retry;

  /// Default title of the shared load-error state when a screen has no more specific subject (AsyncErrorState).
  ///
  /// In en, this message translates to:
  /// **'We couldn\'t load this'**
  String get loadErrorTitle;

  /// Default one-line hint under a load-error title (AsyncErrorState).
  ///
  /// In en, this message translates to:
  /// **'Check your connection and try again.'**
  String get loadErrorRetryHint;

  /// Title when the pet list primary load fails (Home, pet detail).
  ///
  /// In en, this message translates to:
  /// **'We couldn\'t load your pets'**
  String get loadErrorYourPets;

  /// Title when the pet health issues list primary load fails.
  ///
  /// In en, this message translates to:
  /// **'We couldn\'t load health issues'**
  String get loadErrorHealthIssues;

  /// Title when All care entries fail to load.
  ///
  /// In en, this message translates to:
  /// **'We couldn\'t load care items'**
  String get loadErrorCareEntries;

  /// Title when a care item detail primary load fails.
  ///
  /// In en, this message translates to:
  /// **'We couldn\'t load this care item'**
  String get loadErrorCareItem;

  /// Title when pet timeline primary load fails.
  ///
  /// In en, this message translates to:
  /// **'We couldn\'t load the timeline'**
  String get loadErrorTimeline;

  /// Title when weight entries primary load fails.
  ///
  /// In en, this message translates to:
  /// **'We couldn\'t load weight history'**
  String get loadErrorWeightEntries;

  /// Supplemental caption while weight overview loads.
  ///
  /// In en, this message translates to:
  /// **'Loading target and routine…'**
  String get weightTargetRoutineLoading;

  /// Supplemental caption when weight overview fails.
  ///
  /// In en, this message translates to:
  /// **'Target and routine unavailable'**
  String get weightTargetRoutineUnavailable;

  /// Supplemental caption when care item history fails.
  ///
  /// In en, this message translates to:
  /// **'History unavailable'**
  String get historyUnavailable;

  /// Supplemental caption while pet tags load on All pets.
  ///
  /// In en, this message translates to:
  /// **'Loading tag filters…'**
  String get tagFiltersLoading;

  /// Supplemental caption when pet tags fail on All pets.
  ///
  /// In en, this message translates to:
  /// **'Tag filters unavailable'**
  String get tagFiltersUnavailable;

  /// Supplemental caption when care entries fail on tile grids.
  ///
  /// In en, this message translates to:
  /// **'Care status unavailable'**
  String get careStatusUnavailable;

  /// Navigation when a pet record is missing or edit is blocked.
  ///
  /// In en, this message translates to:
  /// **'Back to pets'**
  String get backToPets;

  /// Default accessible label of the shared progress indicator (LabelledProgress).
  ///
  /// In en, this message translates to:
  /// **'Loading'**
  String get loadingLabel;

  /// No description provided for @language.
  ///
  /// In en, this message translates to:
  /// **'Language'**
  String get language;

  /// No description provided for @english.
  ///
  /// In en, this message translates to:
  /// **'English'**
  String get english;

  /// No description provided for @french.
  ///
  /// In en, this message translates to:
  /// **'Français'**
  String get french;

  /// No description provided for @myPets.
  ///
  /// In en, this message translates to:
  /// **'My pets'**
  String get myPets;

  /// No description provided for @myPetsEyebrow.
  ///
  /// In en, this message translates to:
  /// **'My pets'**
  String get myPetsEyebrow;

  /// No description provided for @workspaceShelter.
  ///
  /// In en, this message translates to:
  /// **'Shelter'**
  String get workspaceShelter;

  /// No description provided for @workspaceSwitcherLabel.
  ///
  /// In en, this message translates to:
  /// **'Choose your workspace'**
  String get workspaceSwitcherLabel;

  /// No description provided for @myFosteredPets.
  ///
  /// In en, this message translates to:
  /// **'My Fostered Pets'**
  String get myFosteredPets;

  /// No description provided for @noFosteredPets.
  ///
  /// In en, this message translates to:
  /// **'You are not fostering any pets yet.'**
  String get noFosteredPets;

  /// No description provided for @allPets.
  ///
  /// In en, this message translates to:
  /// **'All pets'**
  String get allPets;

  /// No description provided for @petListStaleBannerOffline.
  ///
  /// In en, this message translates to:
  /// **'Offline — showing pets saved {relativeTime}'**
  String petListStaleBannerOffline(String relativeTime);

  /// No description provided for @petListCacheOutOfDateBannerMessage.
  ///
  /// In en, this message translates to:
  /// **'Saved data may be out of date'**
  String get petListCacheOutOfDateBannerMessage;

  /// No description provided for @petListCacheRetrySemanticsLabel.
  ///
  /// In en, this message translates to:
  /// **'Retry loading pets'**
  String get petListCacheRetrySemanticsLabel;

  /// No description provided for @petCacheRelativeJustNow.
  ///
  /// In en, this message translates to:
  /// **'just now'**
  String get petCacheRelativeJustNow;

  /// No description provided for @petCacheRelativeMinutes.
  ///
  /// In en, this message translates to:
  /// **'{count, plural, =1{1 minute ago} other{{count} minutes ago}}'**
  String petCacheRelativeMinutes(int count);

  /// No description provided for @petCacheRelativeHours.
  ///
  /// In en, this message translates to:
  /// **'{count, plural, =1{1 hour ago} other{{count} hours ago}}'**
  String petCacheRelativeHours(int count);

  /// No description provided for @petCacheRelativeDays.
  ///
  /// In en, this message translates to:
  /// **'{count, plural, =1{1 day ago} other{{count} days ago}}'**
  String petCacheRelativeDays(int count);

  /// No description provided for @careCommandSavedRefreshFailed.
  ///
  /// In en, this message translates to:
  /// **'Saved — couldn\'t refresh. Pull to refresh.'**
  String get careCommandSavedRefreshFailed;

  /// No description provided for @managePets.
  ///
  /// In en, this message translates to:
  /// **'Manage pets'**
  String get managePets;

  /// No description provided for @allCareTitle.
  ///
  /// In en, this message translates to:
  /// **'All care'**
  String allCareTitle(String petName);

  /// No description provided for @viewAllCare.
  ///
  /// In en, this message translates to:
  /// **'View all care'**
  String get viewAllCare;

  /// No description provided for @allCareInactiveSection.
  ///
  /// In en, this message translates to:
  /// **'Other care'**
  String get allCareInactiveSection;

  /// No description provided for @allCareClosedCareTitle.
  ///
  /// In en, this message translates to:
  /// **'Closed care'**
  String get allCareClosedCareTitle;

  /// No description provided for @allCareClosedCareLink.
  ///
  /// In en, this message translates to:
  /// **'Closed care ({count})'**
  String allCareClosedCareLink(int count);

  /// No description provided for @allCareClosedCareEmpty.
  ///
  /// In en, this message translates to:
  /// **'No closed care yet.'**
  String get allCareClosedCareEmpty;

  /// No description provided for @globalEventsPausedCareSection.
  ///
  /// In en, this message translates to:
  /// **'Paused care'**
  String get globalEventsPausedCareSection;

  /// No description provided for @globalEventsClosedCareSection.
  ///
  /// In en, this message translates to:
  /// **'Closed care'**
  String get globalEventsClosedCareSection;

  /// No description provided for @globalEventsLifecycleSection.
  ///
  /// In en, this message translates to:
  /// **'{title} ({count})'**
  String globalEventsLifecycleSection(String title, int count);

  /// No description provided for @globalEventsShowSection.
  ///
  /// In en, this message translates to:
  /// **'Show {title}'**
  String globalEventsShowSection(String title);

  /// No description provided for @globalEventsHideSection.
  ///
  /// In en, this message translates to:
  /// **'Hide {title}'**
  String globalEventsHideSection(String title);

  /// No description provided for @careItemClosedByYou.
  ///
  /// In en, this message translates to:
  /// **'Closed by you'**
  String get careItemClosedByYou;

  /// No description provided for @careItemEndedStatus.
  ///
  /// In en, this message translates to:
  /// **'Ended'**
  String get careItemEndedStatus;

  /// No description provided for @eventFilterClosed.
  ///
  /// In en, this message translates to:
  /// **'Closed'**
  String get eventFilterClosed;

  /// No description provided for @eventFilterRecurring.
  ///
  /// In en, this message translates to:
  /// **'Recurring'**
  String get eventFilterRecurring;

  /// No description provided for @eventFilterOneTime.
  ///
  /// In en, this message translates to:
  /// **'One-time'**
  String get eventFilterOneTime;

  /// No description provided for @eventFilterShowSkipped.
  ///
  /// In en, this message translates to:
  /// **'Show skipped'**
  String get eventFilterShowSkipped;

  /// No description provided for @noEventsYet.
  ///
  /// In en, this message translates to:
  /// **'No events yet'**
  String get noEventsYet;

  /// No description provided for @petEventsSummary.
  ///
  /// In en, this message translates to:
  /// **'{count, plural, =1{1 event} other{{count} events}}'**
  String petEventsSummary(int count);

  /// No description provided for @eventsHistoryEmpty.
  ///
  /// In en, this message translates to:
  /// **'No report history is available for this pet.'**
  String get eventsHistoryEmpty;

  /// No description provided for @filterByOrganization.
  ///
  /// In en, this message translates to:
  /// **'Filter by organisation'**
  String get filterByOrganization;

  /// No description provided for @notifications.
  ///
  /// In en, this message translates to:
  /// **'Notifications'**
  String get notifications;

  /// No description provided for @veterinarians.
  ///
  /// In en, this message translates to:
  /// **'Veterinarians'**
  String get veterinarians;

  /// No description provided for @events.
  ///
  /// In en, this message translates to:
  /// **'To Do'**
  String get events;

  /// No description provided for @userMenu.
  ///
  /// In en, this message translates to:
  /// **'User menu'**
  String get userMenu;

  /// No description provided for @addPet.
  ///
  /// In en, this message translates to:
  /// **'Add Pet'**
  String get addPet;

  /// No description provided for @addNewPet.
  ///
  /// In en, this message translates to:
  /// **'Add a new pet'**
  String get addNewPet;

  /// No description provided for @failedToLoadPets.
  ///
  /// In en, this message translates to:
  /// **'Failed to load pets: {error}'**
  String failedToLoadPets(String error);

  /// No description provided for @noPetsYet.
  ///
  /// In en, this message translates to:
  /// **'No pets yet'**
  String get noPetsYet;

  /// No description provided for @petCareEmptyPetsTitle.
  ///
  /// In en, this message translates to:
  /// **'Who are we caring for?'**
  String get petCareEmptyPetsTitle;

  /// No description provided for @petCareEmptyPetsBody.
  ///
  /// In en, this message translates to:
  /// **'Add your first pet to start keeping track of their care.'**
  String get petCareEmptyPetsBody;

  /// No description provided for @noPetsMatchFilter.
  ///
  /// In en, this message translates to:
  /// **'No pets match this filter.'**
  String get noPetsMatchFilter;

  /// No description provided for @showAllPets.
  ///
  /// In en, this message translates to:
  /// **'Show all pets'**
  String get showAllPets;

  /// No description provided for @addFirstPet.
  ///
  /// In en, this message translates to:
  /// **'Tap + to add your first pet'**
  String get addFirstPet;

  /// No description provided for @petDetails.
  ///
  /// In en, this message translates to:
  /// **'Pet Details'**
  String get petDetails;

  /// No description provided for @petDetailsFor.
  ///
  /// In en, this message translates to:
  /// **'View pet details for {petName}'**
  String petDetailsFor(String petName);

  /// No description provided for @petNotFound.
  ///
  /// In en, this message translates to:
  /// **'Pet not found'**
  String get petNotFound;

  /// Context for a missing pet record; not a load or server failure.
  ///
  /// In en, this message translates to:
  /// **'This pet isn\'t in your list. It may have been removed or the link is out of date.'**
  String get petNotFoundDetail;

  /// No description provided for @errorWithMessage.
  ///
  /// In en, this message translates to:
  /// **'Error: {error}'**
  String errorWithMessage(String error);

  /// No description provided for @goBack.
  ///
  /// In en, this message translates to:
  /// **'Go back'**
  String get goBack;

  /// No description provided for @editPet.
  ///
  /// In en, this message translates to:
  /// **'Edit Pet'**
  String get editPet;

  /// No description provided for @neuteredSpayed.
  ///
  /// In en, this message translates to:
  /// **'Neutered / Spayed: {date}'**
  String neuteredSpayed(String date);

  /// No description provided for @idLabel.
  ///
  /// In en, this message translates to:
  /// **'ID: {id}'**
  String idLabel(String id);

  /// No description provided for @insuranceDetails.
  ///
  /// In en, this message translates to:
  /// **'Insurance Details'**
  String get insuranceDetails;

  /// No description provided for @noVetAssigned.
  ///
  /// In en, this message translates to:
  /// **'No vet assigned'**
  String get noVetAssigned;

  /// No description provided for @addVetFirst.
  ///
  /// In en, this message translates to:
  /// **'Add a veterinarian. No vets yet.'**
  String get addVetFirst;

  /// No description provided for @petCareEmptyVetTitle.
  ///
  /// In en, this message translates to:
  /// **'Keep your vet close at hand'**
  String get petCareEmptyVetTitle;

  /// No description provided for @petCareEmptyVetBody.
  ///
  /// In en, this message translates to:
  /// **'Add your veterinary clinic so their details are here when you need them.'**
  String get petCareEmptyVetBody;

  /// No description provided for @selectVeterinarian.
  ///
  /// In en, this message translates to:
  /// **'Select veterinarian'**
  String get selectVeterinarian;

  /// No description provided for @removeVet.
  ///
  /// In en, this message translates to:
  /// **'Remove vet'**
  String get removeVet;

  /// No description provided for @passedAway.
  ///
  /// In en, this message translates to:
  /// **'Passed Away'**
  String get passedAway;

  /// No description provided for @rainbowBridge.
  ///
  /// In en, this message translates to:
  /// **'Rainbow bridge'**
  String get rainbowBridge;

  /// No description provided for @weightTracking.
  ///
  /// In en, this message translates to:
  /// **'Weight tracking'**
  String get weightTracking;

  /// No description provided for @weightHubSettingsTitle.
  ///
  /// In en, this message translates to:
  /// **'Weight settings'**
  String get weightHubSettingsTitle;

  /// No description provided for @weightHubSettingsEditTitle.
  ///
  /// In en, this message translates to:
  /// **'Edit weight settings'**
  String get weightHubSettingsEditTitle;

  /// No description provided for @addEntry.
  ///
  /// In en, this message translates to:
  /// **'Add Health Event'**
  String get addEntry;

  /// No description provided for @errorLoadingWeightData.
  ///
  /// In en, this message translates to:
  /// **'Error loading weight data: {error}'**
  String errorLoadingWeightData(String error);

  /// No description provided for @noWeightDataYet.
  ///
  /// In en, this message translates to:
  /// **'No weight data yet'**
  String get noWeightDataYet;

  /// No description provided for @tapAddEntryToStart.
  ///
  /// In en, this message translates to:
  /// **'Tap \"Add Entry\" to start tracking'**
  String get tapAddEntryToStart;

  /// No description provided for @addWeightEntry.
  ///
  /// In en, this message translates to:
  /// **'Add weight entry'**
  String get addWeightEntry;

  /// No description provided for @addEventEventsOption.
  ///
  /// In en, this message translates to:
  /// **'Events'**
  String get addEventEventsOption;

  /// No description provided for @addEventWeightEntryOption.
  ///
  /// In en, this message translates to:
  /// **'Weight entry'**
  String get addEventWeightEntryOption;

  /// No description provided for @selectDate.
  ///
  /// In en, this message translates to:
  /// **'Select date for weight entry'**
  String get selectDate;

  /// Placeholder when no date of birth is chosen on the pet profile form.
  ///
  /// In en, this message translates to:
  /// **'Select date of birth'**
  String get selectPetDateOfBirth;

  /// No description provided for @date.
  ///
  /// In en, this message translates to:
  /// **'Date'**
  String get date;

  /// No description provided for @weightWithUnit.
  ///
  /// In en, this message translates to:
  /// **'Weight ({unit})'**
  String weightWithUnit(String unit);

  /// No description provided for @notesOptional.
  ///
  /// In en, this message translates to:
  /// **'Notes (optional)'**
  String get notesOptional;

  /// No description provided for @pleaseEnterValidWeight.
  ///
  /// In en, this message translates to:
  /// **'Please enter a valid weight'**
  String get pleaseEnterValidWeight;

  /// No description provided for @weightFormatHint.
  ///
  /// In en, this message translates to:
  /// **'Enter a number greater than 0, e.g. 12.5'**
  String get weightFormatHint;

  /// No description provided for @deleteWeightEntry.
  ///
  /// In en, this message translates to:
  /// **'Delete weight entry'**
  String get deleteWeightEntry;

  /// No description provided for @weightChartLabel.
  ///
  /// In en, this message translates to:
  /// **'Weight chart showing {count} entries'**
  String weightChartLabel(int count);

  /// No description provided for @weightRecordAction.
  ///
  /// In en, this message translates to:
  /// **'Record weight'**
  String get weightRecordAction;

  /// No description provided for @weightRecordSheetTitle.
  ///
  /// In en, this message translates to:
  /// **'Record weight'**
  String get weightRecordSheetTitle;

  /// No description provided for @weightEditSheetTitle.
  ///
  /// In en, this message translates to:
  /// **'Edit weight'**
  String get weightEditSheetTitle;

  /// No description provided for @weightFieldLabelUnit.
  ///
  /// In en, this message translates to:
  /// **'Weight ({unit})'**
  String weightFieldLabelUnit(String unit);

  /// No description provided for @weightCountsAs.
  ///
  /// In en, this message translates to:
  /// **'Counts as {routine}'**
  String weightCountsAs(String routine);

  /// No description provided for @weightCountsAsChoiceHelp.
  ///
  /// In en, this message translates to:
  /// **'Choose which weigh-in this counts as'**
  String get weightCountsAsChoiceHelp;

  /// No description provided for @weightDontCount.
  ///
  /// In en, this message translates to:
  /// **'Don\'t count it as a weigh-in'**
  String get weightDontCount;

  /// No description provided for @weightCountAsWeighInAction.
  ///
  /// In en, this message translates to:
  /// **'Count as a weigh-in'**
  String get weightCountAsWeighInAction;

  /// No description provided for @weightFulfilmentStale.
  ///
  /// In en, this message translates to:
  /// **'That weigh-in can\'t take this weight any more. Check and save again.'**
  String get weightFulfilmentStale;

  /// No description provided for @weightCheckingWeighIn.
  ///
  /// In en, this message translates to:
  /// **'Checking for a due weigh-in…'**
  String get weightCheckingWeighIn;

  /// No description provided for @weightCheckFailed.
  ///
  /// In en, this message translates to:
  /// **'Couldn\'t check for a due weigh-in.'**
  String get weightCheckFailed;

  /// No description provided for @weightCheckFailedWontCount.
  ///
  /// In en, this message translates to:
  /// **'You can still save this weight. It won\'t count as a weigh-in. To count it later, open it from the weight list and choose Count as a weigh-in.'**
  String get weightCheckFailedWontCount;

  /// No description provided for @weightCheckTimedOut.
  ///
  /// In en, this message translates to:
  /// **'We couldn\'t confirm a due weigh-in in time. You can still save this weight, but it won\'t count as a weigh-in. To count it later, open it from the weight list and choose Count as a weigh-in.'**
  String get weightCheckTimedOut;

  /// No description provided for @weightCheckRetry.
  ///
  /// In en, this message translates to:
  /// **'Retry'**
  String get weightCheckRetry;

  /// No description provided for @weightSaved.
  ///
  /// In en, this message translates to:
  /// **'Weight saved'**
  String get weightSaved;

  /// No description provided for @weightSavedCountedAs.
  ///
  /// In en, this message translates to:
  /// **'Saved · counted as {routine}'**
  String weightSavedCountedAs(String routine);

  /// No description provided for @weightWeighInUndone.
  ///
  /// In en, this message translates to:
  /// **'Weigh-in undone'**
  String get weightWeighInUndone;

  /// No description provided for @weightLinkedEditInfo.
  ///
  /// In en, this message translates to:
  /// **'Counts as {routine} ({date}). Changing the date also changes when the weigh-in was done.'**
  String weightLinkedEditInfo(String routine, String date);

  /// No description provided for @weightDateInFuture.
  ///
  /// In en, this message translates to:
  /// **'The date can\'t be in the future'**
  String get weightDateInFuture;

  /// No description provided for @weightDateBeforeRoutineStart.
  ///
  /// In en, this message translates to:
  /// **'The date can\'t be before the routine started'**
  String get weightDateBeforeRoutineStart;

  /// No description provided for @weightDeleteTitle.
  ///
  /// In en, this message translates to:
  /// **'Delete this weight?'**
  String get weightDeleteTitle;

  /// No description provided for @weightDeleteBody.
  ///
  /// In en, this message translates to:
  /// **'This can\'t be undone.'**
  String get weightDeleteBody;

  /// No description provided for @weightDeleteLinkedBody.
  ///
  /// In en, this message translates to:
  /// **'It counted as {routine} on {date}. Deleting it marks that weigh-in as not done.'**
  String weightDeleteLinkedBody(String routine, String date);

  /// No description provided for @weightDeletedReopened.
  ///
  /// In en, this message translates to:
  /// **'Weight deleted · {routine} is due again'**
  String weightDeletedReopened(String routine);

  /// No description provided for @weightSinceChange.
  ///
  /// In en, this message translates to:
  /// **'{change} since {date}'**
  String weightSinceChange(String change, String date);

  /// No description provided for @weightEntryChange.
  ///
  /// In en, this message translates to:
  /// **'{change}'**
  String weightEntryChange(String change);

  /// No description provided for @weightNoChange.
  ///
  /// In en, this message translates to:
  /// **'No change'**
  String get weightNoChange;

  /// No description provided for @weightRecordedOn.
  ///
  /// In en, this message translates to:
  /// **'Recorded {date}'**
  String weightRecordedOn(String date);

  /// No description provided for @weightTargetLine.
  ///
  /// In en, this message translates to:
  /// **'Target {weight} · {authority}'**
  String weightTargetLine(String weight, String authority);

  /// No description provided for @weightAuthorityVet.
  ///
  /// In en, this message translates to:
  /// **'set by the vet'**
  String get weightAuthorityVet;

  /// No description provided for @weightAuthorityGuardian.
  ///
  /// In en, this message translates to:
  /// **'your reference'**
  String get weightAuthorityGuardian;

  /// No description provided for @weightAuthorityBaseline.
  ///
  /// In en, this message translates to:
  /// **'usual weight'**
  String get weightAuthorityBaseline;

  /// No description provided for @weightLegendWeighIn.
  ///
  /// In en, this message translates to:
  /// **'Weigh-in'**
  String get weightLegendWeighIn;

  /// No description provided for @weightLegendOther.
  ///
  /// In en, this message translates to:
  /// **'Other weight'**
  String get weightLegendOther;

  /// No description provided for @weightRoutinesTitle.
  ///
  /// In en, this message translates to:
  /// **'Weigh-in routine'**
  String get weightRoutinesTitle;

  /// No description provided for @weightNoRoutineTitle.
  ///
  /// In en, this message translates to:
  /// **'No weigh-in routine'**
  String get weightNoRoutineTitle;

  /// No description provided for @weightNoRoutineBody.
  ///
  /// In en, this message translates to:
  /// **'A regular weigh-in helps spot changes early.'**
  String get weightNoRoutineBody;

  /// No description provided for @weightSetUpRoutine.
  ///
  /// In en, this message translates to:
  /// **'Set up a weigh-in routine'**
  String get weightSetUpRoutine;

  /// No description provided for @weightNextWeighIn.
  ///
  /// In en, this message translates to:
  /// **'Next weigh-in {date} · {status}'**
  String weightNextWeighIn(String date, String status);

  /// No description provided for @weightRoutinePaused.
  ///
  /// In en, this message translates to:
  /// **'Paused'**
  String get weightRoutinePaused;

  /// No description provided for @weightSourceClinic.
  ///
  /// In en, this message translates to:
  /// **'From the vet'**
  String get weightSourceClinic;

  /// No description provided for @weightSourceDevice.
  ///
  /// In en, this message translates to:
  /// **'From a scale'**
  String get weightSourceDevice;

  /// No description provided for @weightSourceImported.
  ///
  /// In en, this message translates to:
  /// **'Imported'**
  String get weightSourceImported;

  /// No description provided for @weightSeeAll.
  ///
  /// In en, this message translates to:
  /// **'See all weights'**
  String get weightSeeAll;

  /// No description provided for @weightNoneRecordedYet.
  ///
  /// In en, this message translates to:
  /// **'No weight recorded yet'**
  String get weightNoneRecordedYet;

  /// No description provided for @weightTodayFieldLabelUnit.
  ///
  /// In en, this message translates to:
  /// **'Weight today ({unit})'**
  String weightTodayFieldLabelUnit(String unit);

  /// No description provided for @petProfileWeightRow.
  ///
  /// In en, this message translates to:
  /// **'Weight {weight} · recorded {date}'**
  String petProfileWeightRow(String weight, String date);

  /// No description provided for @petProfileNoWeightRecorded.
  ///
  /// In en, this message translates to:
  /// **'No weight recorded yet'**
  String get petProfileNoWeightRecorded;

  /// No description provided for @healthEvents.
  ///
  /// In en, this message translates to:
  /// **'Health Events'**
  String get healthEvents;

  /// No description provided for @otherEvents.
  ///
  /// In en, this message translates to:
  /// **'Other events'**
  String get otherEvents;

  /// No description provided for @addOtherEvent.
  ///
  /// In en, this message translates to:
  /// **'Add event'**
  String get addOtherEvent;

  /// No description provided for @careEvent.
  ///
  /// In en, this message translates to:
  /// **'Care event'**
  String get careEvent;

  /// No description provided for @careEvents.
  ///
  /// In en, this message translates to:
  /// **'Care events'**
  String get careEvents;

  /// No description provided for @addHealthEntry.
  ///
  /// In en, this message translates to:
  /// **'Add health entry'**
  String get addHealthEntry;

  /// No description provided for @noEntriesYet.
  ///
  /// In en, this message translates to:
  /// **'No entries yet'**
  String get noEntriesYet;

  /// No description provided for @noTypeEntriesYet.
  ///
  /// In en, this message translates to:
  /// **'No {type} entries yet'**
  String noTypeEntriesYet(String type);

  /// No description provided for @tapPlusToAdd.
  ///
  /// In en, this message translates to:
  /// **'Tap + to add one'**
  String get tapPlusToAdd;

  /// No description provided for @errorLoadingEntries.
  ///
  /// In en, this message translates to:
  /// **'Error loading entries:\n{error}'**
  String errorLoadingEntries(String error);

  /// No description provided for @all.
  ///
  /// In en, this message translates to:
  /// **'All'**
  String get all;

  /// No description provided for @medications.
  ///
  /// In en, this message translates to:
  /// **'Medications'**
  String get medications;

  /// No description provided for @preventives.
  ///
  /// In en, this message translates to:
  /// **'Preventives'**
  String get preventives;

  /// No description provided for @vetVisits.
  ///
  /// In en, this message translates to:
  /// **'Vet Visits'**
  String get vetVisits;

  /// No description provided for @other.
  ///
  /// In en, this message translates to:
  /// **'Other'**
  String get other;

  /// No description provided for @overdue.
  ///
  /// In en, this message translates to:
  /// **'Overdue'**
  String get overdue;

  /// No description provided for @today.
  ///
  /// In en, this message translates to:
  /// **'Today'**
  String get today;

  /// No description provided for @todayAllClear.
  ///
  /// In en, this message translates to:
  /// **'Everything is on track.'**
  String get todayAllClear;

  /// No description provided for @todayAttentionSummary.
  ///
  /// In en, this message translates to:
  /// **'{overdueCount} overdue · {dueTodayCount} due today'**
  String todayAttentionSummary(int overdueCount, int dueTodayCount);

  /// No description provided for @todayLoadError.
  ///
  /// In en, this message translates to:
  /// **'We couldn\'t load today\'s care summary.'**
  String get todayLoadError;

  /// No description provided for @todayOverdueCount.
  ///
  /// In en, this message translates to:
  /// **'{count, plural, =0{No overdue care} =1{1 overdue item} other{{count} overdue items}}'**
  String todayOverdueCount(int count);

  /// No description provided for @todayDueCount.
  ///
  /// In en, this message translates to:
  /// **'{count, plural, =0{Nothing due today} =1{1 item due today} other{{count} items due today}}'**
  String todayDueCount(int count);

  /// No description provided for @careStatusAllClear.
  ///
  /// In en, this message translates to:
  /// **'All clear'**
  String get careStatusAllClear;

  /// No description provided for @careStatusUpcoming.
  ///
  /// In en, this message translates to:
  /// **'Care coming up'**
  String get careStatusUpcoming;

  /// No description provided for @careStatusAllSet.
  ///
  /// In en, this message translates to:
  /// **'All Set'**
  String get careStatusAllSet;

  /// No description provided for @careStatusWorthACheck.
  ///
  /// In en, this message translates to:
  /// **'Worth a Check'**
  String get careStatusWorthACheck;

  /// No description provided for @careStatusTimeToFollowUp.
  ///
  /// In en, this message translates to:
  /// **'Time to Follow Up'**
  String get careStatusTimeToFollowUp;

  /// No description provided for @petTileTemporaryCareUntil.
  ///
  /// In en, this message translates to:
  /// **'Until {date}'**
  String petTileTemporaryCareUntil(String date);

  /// No description provided for @petTileTemporaryCareSemantics.
  ///
  /// In en, this message translates to:
  /// **'Temporary carer until {date}'**
  String petTileTemporaryCareSemantics(String date);

  /// No description provided for @petTileStatusNoCarePlanned.
  ///
  /// In en, this message translates to:
  /// **'No care planned'**
  String get petTileStatusNoCarePlanned;

  /// No description provided for @petTileStatusUpToDate.
  ///
  /// In en, this message translates to:
  /// **'Up to date'**
  String get petTileStatusUpToDate;

  /// No description provided for @petTileStatusDueToday.
  ///
  /// In en, this message translates to:
  /// **'Due today'**
  String get petTileStatusDueToday;

  /// No description provided for @petPhotoPlaceholderSemantics.
  ///
  /// In en, this message translates to:
  /// **'No photo for {petName}, {species}'**
  String petPhotoPlaceholderSemantics(String petName, String species);

  /// No description provided for @petPhotoPlaceholderNeutralSemantics.
  ///
  /// In en, this message translates to:
  /// **'No photo for {petName}'**
  String petPhotoPlaceholderNeutralSemantics(String petName);

  /// No description provided for @petPhotoPlaceholderGenericSemantics.
  ///
  /// In en, this message translates to:
  /// **'No photo available'**
  String get petPhotoPlaceholderGenericSemantics;

  /// No description provided for @careStatusAllSetBody.
  ///
  /// In en, this message translates to:
  /// **'Everything you\'re currently tracking is up to date.'**
  String get careStatusAllSetBody;

  /// No description provided for @careStatusReviewAction.
  ///
  /// In en, this message translates to:
  /// **'Review'**
  String get careStatusReviewAction;

  /// No description provided for @careStatusViewAction.
  ///
  /// In en, this message translates to:
  /// **'View action'**
  String get careStatusViewAction;

  /// No description provided for @profilePromptChipMissing.
  ///
  /// In en, this message translates to:
  /// **'Microchip details not added'**
  String get profilePromptChipMissing;

  /// No description provided for @profilePromptNeuterMissing.
  ///
  /// In en, this message translates to:
  /// **'Neutering status not recorded'**
  String get profilePromptNeuterMissing;

  /// No description provided for @profileFactCaptureRecord.
  ///
  /// In en, this message translates to:
  /// **'Record'**
  String get profileFactCaptureRecord;

  /// No description provided for @profileFactCaptureNeuterTitle.
  ///
  /// In en, this message translates to:
  /// **'Record neutering status'**
  String get profileFactCaptureNeuterTitle;

  /// No description provided for @profileFactCaptureChipTitle.
  ///
  /// In en, this message translates to:
  /// **'Record microchip status'**
  String get profileFactCaptureChipTitle;

  /// No description provided for @profileCompletenessCategory.
  ///
  /// In en, this message translates to:
  /// **'Profile'**
  String get profileCompletenessCategory;

  /// No description provided for @profileCompletenessWhyNeuterBody.
  ///
  /// In en, this message translates to:
  /// **'Recording whether your pet is neutered helps tailor care reminders. Ask your vet if you are unsure.'**
  String get profileCompletenessWhyNeuterBody;

  /// No description provided for @profileCompletenessWhyChipBody.
  ///
  /// In en, this message translates to:
  /// **'A microchip ID helps identify your pet if they are lost. Check local rules for registration.'**
  String get profileCompletenessWhyChipBody;

  /// No description provided for @careWelfareMicrochipTitle.
  ///
  /// In en, this message translates to:
  /// **'Microchip not recorded'**
  String get careWelfareMicrochipTitle;

  /// No description provided for @careWelfareMicrochipWhy.
  ///
  /// In en, this message translates to:
  /// **'A microchip can help identify your pet if they are lost. Check local rules for registration.'**
  String get careWelfareMicrochipWhy;

  /// No description provided for @careWelfareMicrochipRecord.
  ///
  /// In en, this message translates to:
  /// **'Update microchip status'**
  String get careWelfareMicrochipRecord;

  /// No description provided for @careWelfareNeuterTitle.
  ///
  /// In en, this message translates to:
  /// **'Neutering status not recorded'**
  String get careWelfareNeuterTitle;

  /// No description provided for @careWelfareNeuterWhy.
  ///
  /// In en, this message translates to:
  /// **'Recording whether your pet is neutered helps tailor care reminders. Ask your vet if you are unsure.'**
  String get careWelfareNeuterWhy;

  /// No description provided for @careWelfareNeuterRecord.
  ///
  /// In en, this message translates to:
  /// **'Update neutering status'**
  String get careWelfareNeuterRecord;

  /// No description provided for @careWelfareVaccinationTitle.
  ///
  /// In en, this message translates to:
  /// **'Vaccination history not recorded'**
  String get careWelfareVaccinationTitle;

  /// No description provided for @careWelfareVaccinationWhy.
  ///
  /// In en, this message translates to:
  /// **'Keeping a simple list of vaccinations helps you and your vet stay aligned. Ask your vet which vaccines matter for your pet.'**
  String get careWelfareVaccinationWhy;

  /// No description provided for @careWelfareVaccinationRecord.
  ///
  /// In en, this message translates to:
  /// **'Record a vaccination'**
  String get careWelfareVaccinationRecord;

  /// No description provided for @profileCompletenessNotForMyPet.
  ///
  /// In en, this message translates to:
  /// **'Not for my pet'**
  String get profileCompletenessNotForMyPet;

  /// No description provided for @petHealthAndHistoryTitle.
  ///
  /// In en, this message translates to:
  /// **'Health & history'**
  String get petHealthAndHistoryTitle;

  /// No description provided for @petDetailAtAGlanceTitle.
  ///
  /// In en, this message translates to:
  /// **'At a glance'**
  String get petDetailAtAGlanceTitle;

  /// No description provided for @shareUtilitiesSectionTitle.
  ///
  /// In en, this message translates to:
  /// **'Links and ownership'**
  String get shareUtilitiesSectionTitle;

  /// No description provided for @shareLinkUtilitiesSectionTitle.
  ///
  /// In en, this message translates to:
  /// **'Share links'**
  String get shareLinkUtilitiesSectionTitle;

  /// No description provided for @shareOwnershipUtilitiesSectionTitle.
  ///
  /// In en, this message translates to:
  /// **'Transfer ownership'**
  String get shareOwnershipUtilitiesSectionTitle;

  /// No description provided for @weightInsightLastRecorded.
  ///
  /// In en, this message translates to:
  /// **'{weight} · last recorded {date}'**
  String weightInsightLastRecorded(String weight, String date);

  /// No description provided for @dismiss.
  ///
  /// In en, this message translates to:
  /// **'Dismiss'**
  String get dismiss;

  /// No description provided for @careActionsSubtitle.
  ///
  /// In en, this message translates to:
  /// **'What\'s due from those routines and other scheduled care.'**
  String get careActionsSubtitle;

  /// No description provided for @careProgressionEstablishedMarker.
  ///
  /// In en, this message translates to:
  /// **'Established'**
  String get careProgressionEstablishedMarker;

  /// No description provided for @careProgressionMilestoneTitle.
  ///
  /// In en, this message translates to:
  /// **'A little milestone'**
  String get careProgressionMilestoneTitle;

  /// No description provided for @careProgressionWeightEstablishedBody.
  ///
  /// In en, this message translates to:
  /// **'{petName}\'s regular weight monitoring is now part of her routine care.'**
  String careProgressionWeightEstablishedBody(String petName);

  /// No description provided for @careProgressionFirstCareCombinedBody.
  ///
  /// In en, this message translates to:
  /// **'{petName}\'s regular weight monitoring is now part of her routine care — her first care rhythm to become routine.'**
  String careProgressionFirstCareCombinedBody(String petName);

  /// No description provided for @careFamilyFieldLabel.
  ///
  /// In en, this message translates to:
  /// **'Care category'**
  String get careFamilyFieldLabel;

  /// No description provided for @careFamilyFieldHelper.
  ///
  /// In en, this message translates to:
  /// **'Choose what kind of care this entry represents.'**
  String get careFamilyFieldHelper;

  /// No description provided for @careFamilySelectHint.
  ///
  /// In en, this message translates to:
  /// **'Select a category'**
  String get careFamilySelectHint;

  /// No description provided for @careFamilyRequiredError.
  ///
  /// In en, this message translates to:
  /// **'Choose a care category before saving.'**
  String get careFamilyRequiredError;

  /// No description provided for @careFamilySuggestionTitle.
  ///
  /// In en, this message translates to:
  /// **'Suggested care category'**
  String get careFamilySuggestionTitle;

  /// No description provided for @careFamilySuggestionMessage.
  ///
  /// In en, this message translates to:
  /// **'This entry has no category yet. We suggest {familyLabel} — accept it, choose another, or dismiss to keep it uncategorised.'**
  String careFamilySuggestionMessage(String familyLabel);

  /// No description provided for @careFamilySuggestionAccept.
  ///
  /// In en, this message translates to:
  /// **'Use suggestion'**
  String get careFamilySuggestionAccept;

  /// No description provided for @careFamilySuggestionChooseDifferent.
  ///
  /// In en, this message translates to:
  /// **'Choose different'**
  String get careFamilySuggestionChooseDifferent;

  /// No description provided for @careFamilySuggestionDismiss.
  ///
  /// In en, this message translates to:
  /// **'Dismiss suggestion'**
  String get careFamilySuggestionDismiss;

  /// No description provided for @careFamilySuggestionSemanticLabel.
  ///
  /// In en, this message translates to:
  /// **'Suggested care category: {familyLabel}'**
  String careFamilySuggestionSemanticLabel(String familyLabel);

  /// No description provided for @careFamilyMedication.
  ///
  /// In en, this message translates to:
  /// **'Medication'**
  String get careFamilyMedication;

  /// No description provided for @careFamilyVaccination.
  ///
  /// In en, this message translates to:
  /// **'Vaccination'**
  String get careFamilyVaccination;

  /// No description provided for @careFamilyParasitePrevention.
  ///
  /// In en, this message translates to:
  /// **'Parasite prevention'**
  String get careFamilyParasitePrevention;

  /// No description provided for @careFamilyWellnessReview.
  ///
  /// In en, this message translates to:
  /// **'Wellness review'**
  String get careFamilyWellnessReview;

  /// No description provided for @careFamilyDental.
  ///
  /// In en, this message translates to:
  /// **'Dental care'**
  String get careFamilyDental;

  /// No description provided for @careFamilyWeightMonitoring.
  ///
  /// In en, this message translates to:
  /// **'Weight monitoring'**
  String get careFamilyWeightMonitoring;

  /// No description provided for @careFamilyGrooming.
  ///
  /// In en, this message translates to:
  /// **'Grooming'**
  String get careFamilyGrooming;

  /// No description provided for @careFamilyNailCare.
  ///
  /// In en, this message translates to:
  /// **'Nail care'**
  String get careFamilyNailCare;

  /// No description provided for @careFamilyOther.
  ///
  /// In en, this message translates to:
  /// **'Other care'**
  String get careFamilyOther;

  /// No description provided for @careFilterGroupPrevention.
  ///
  /// In en, this message translates to:
  /// **'Prevention'**
  String get careFilterGroupPrevention;

  /// No description provided for @careFilterGroupClinical.
  ///
  /// In en, this message translates to:
  /// **'Clinical'**
  String get careFilterGroupClinical;

  /// No description provided for @careFilterGroupLifestyle.
  ///
  /// In en, this message translates to:
  /// **'Lifestyle'**
  String get careFilterGroupLifestyle;

  /// No description provided for @careSettingFieldLabel.
  ///
  /// In en, this message translates to:
  /// **'Where'**
  String get careSettingFieldLabel;

  /// No description provided for @careSettingFieldHelper.
  ///
  /// In en, this message translates to:
  /// **'Where this care happens or who delivers it.'**
  String get careSettingFieldHelper;

  /// No description provided for @careSettingHome.
  ///
  /// In en, this message translates to:
  /// **'At home'**
  String get careSettingHome;

  /// No description provided for @careSettingVet.
  ///
  /// In en, this message translates to:
  /// **'At the vet'**
  String get careSettingVet;

  /// No description provided for @careSettingOther.
  ///
  /// In en, this message translates to:
  /// **'Somewhere else'**
  String get careSettingOther;

  /// No description provided for @careImportanceFieldLabel.
  ///
  /// In en, this message translates to:
  /// **'Priority'**
  String get careImportanceFieldLabel;

  /// No description provided for @careImportanceFieldHelper.
  ///
  /// In en, this message translates to:
  /// **'How important this care is for your pet\'s health.'**
  String get careImportanceFieldHelper;

  /// No description provided for @careImportanceEssential.
  ///
  /// In en, this message translates to:
  /// **'Essential'**
  String get careImportanceEssential;

  /// No description provided for @careImportanceRecommended.
  ///
  /// In en, this message translates to:
  /// **'Recommended'**
  String get careImportanceRecommended;

  /// No description provided for @careImportanceOptional.
  ///
  /// In en, this message translates to:
  /// **'Optional'**
  String get careImportanceOptional;

  /// No description provided for @carePlanningToggleLabel.
  ///
  /// In en, this message translates to:
  /// **'Planning'**
  String get carePlanningToggleLabel;

  /// No description provided for @carePlanningFieldHelper.
  ///
  /// In en, this message translates to:
  /// **'Plan upcoming care or record something that already happened.'**
  String get carePlanningFieldHelper;

  /// No description provided for @carePlanningPlanned.
  ///
  /// In en, this message translates to:
  /// **'Plan this care'**
  String get carePlanningPlanned;

  /// No description provided for @carePlanningUnplanned.
  ///
  /// In en, this message translates to:
  /// **'Already happened'**
  String get carePlanningUnplanned;

  /// No description provided for @recordHealthEntry.
  ///
  /// In en, this message translates to:
  /// **'Record care'**
  String get recordHealthEntry;

  /// No description provided for @completedOnRequired.
  ///
  /// In en, this message translates to:
  /// **'Enter when this care was completed'**
  String get completedOnRequired;

  /// No description provided for @careSourceGuardianDefined.
  ///
  /// In en, this message translates to:
  /// **'Added by you'**
  String get careSourceGuardianDefined;

  /// No description provided for @careSourceVetInstruction.
  ///
  /// In en, this message translates to:
  /// **'From your vet'**
  String get careSourceVetInstruction;

  /// No description provided for @careSourceTreatmentSchedule.
  ///
  /// In en, this message translates to:
  /// **'Treatment schedule'**
  String get careSourceTreatmentSchedule;

  /// No description provided for @careSourceCarePlan.
  ///
  /// In en, this message translates to:
  /// **'Care plan'**
  String get careSourceCarePlan;

  /// No description provided for @careSourceAgathaAccepted.
  ///
  /// In en, this message translates to:
  /// **'Accepted from Agatha'**
  String get careSourceAgathaAccepted;

  /// No description provided for @careSourceAgathaAdjusted.
  ///
  /// In en, this message translates to:
  /// **'Adjusted with Agatha'**
  String get careSourceAgathaAdjusted;

  /// No description provided for @careSourceSystemDefault.
  ///
  /// In en, this message translates to:
  /// **'Default schedule'**
  String get careSourceSystemDefault;

  /// No description provided for @careSuggestionTitle.
  ///
  /// In en, this message translates to:
  /// **'Agatha recommends'**
  String get careSuggestionTitle;

  /// No description provided for @careSuggestionEyebrowAgatha.
  ///
  /// In en, this message translates to:
  /// **'Agatha'**
  String get careSuggestionEyebrowAgatha;

  /// No description provided for @careSuggestionEyebrowRecommends.
  ///
  /// In en, this message translates to:
  /// **'recommends'**
  String get careSuggestionEyebrowRecommends;

  /// No description provided for @careSuggestionLater.
  ///
  /// In en, this message translates to:
  /// **'Later'**
  String get careSuggestionLater;

  /// No description provided for @careSuggestionNoThanks.
  ///
  /// In en, this message translates to:
  /// **'No thanks'**
  String get careSuggestionNoThanks;

  /// No description provided for @careSuggestionWhyLink.
  ///
  /// In en, this message translates to:
  /// **'Why this matters'**
  String get careSuggestionWhyLink;

  /// No description provided for @careSuggestionDisplayTitleWeightMonitoringRhythm.
  ///
  /// In en, this message translates to:
  /// **'Monthly weight check'**
  String get careSuggestionDisplayTitleWeightMonitoringRhythm;

  /// No description provided for @careSuggestionDisplayTitleDentalReviewRhythm.
  ///
  /// In en, this message translates to:
  /// **'Annual dental check-in'**
  String get careSuggestionDisplayTitleDentalReviewRhythm;

  /// No description provided for @careSuggestionDisplayTitleWellnessReviewRhythm.
  ///
  /// In en, this message translates to:
  /// **'Annual wellness checkup'**
  String get careSuggestionDisplayTitleWellnessReviewRhythm;

  /// No description provided for @careSuggestionAccept.
  ///
  /// In en, this message translates to:
  /// **'Add routine'**
  String get careSuggestionAccept;

  /// No description provided for @careSuggestionRhythmAdded.
  ///
  /// In en, this message translates to:
  /// **'{name} routine added'**
  String careSuggestionRhythmAdded(String name);

  /// No description provided for @careSuggestionRespondFailed.
  ///
  /// In en, this message translates to:
  /// **'Could not update this suggestion. Try again.'**
  String get careSuggestionRespondFailed;

  /// No description provided for @notificationSuggestionAcceptUnavailable.
  ///
  /// In en, this message translates to:
  /// **'This suggestion isn\'t ready yet. Try refreshing your inbox.'**
  String get notificationSuggestionAcceptUnavailable;

  /// No description provided for @careSafeguardDismissFailed.
  ///
  /// In en, this message translates to:
  /// **'Could not dismiss this. Try again.'**
  String get careSafeguardDismissFailed;

  /// No description provided for @careSuggestionEditForbidden.
  ///
  /// In en, this message translates to:
  /// **'You can view this pet\'s care but cannot add routines.'**
  String get careSuggestionEditForbidden;

  /// No description provided for @notificationSuggestionVetDisclaimer.
  ///
  /// In en, this message translates to:
  /// **'Agatha isn\'t a vet. If you\'re worried, talk to your vet.'**
  String get notificationSuggestionVetDisclaimer;

  /// No description provided for @careSuggestionDismiss.
  ///
  /// In en, this message translates to:
  /// **'Dismiss'**
  String get careSuggestionDismiss;

  /// No description provided for @careSuggestionNotRelevant.
  ///
  /// In en, this message translates to:
  /// **'Not relevant'**
  String get careSuggestionNotRelevant;

  /// No description provided for @careSuggestionWhy.
  ///
  /// In en, this message translates to:
  /// **'Why?'**
  String get careSuggestionWhy;

  /// No description provided for @careSuggestionWhyTitle.
  ///
  /// In en, this message translates to:
  /// **'Why Agatha suggests this'**
  String get careSuggestionWhyTitle;

  /// No description provided for @careSuggestionGenericWhy.
  ///
  /// In en, this message translates to:
  /// **'This recurring routine puts steady care on your calendar so important tasks are less likely to slip when life gets busy.'**
  String get careSuggestionGenericWhy;

  /// No description provided for @careSuggestionWeightMonitoringWhy.
  ///
  /// In en, this message translates to:
  /// **'Monthly weigh-ins build a simple record, making gradual weight changes easier to notice between vet visits.'**
  String get careSuggestionWeightMonitoringWhy;

  /// No description provided for @careSuggestionDentalWhy.
  ///
  /// In en, this message translates to:
  /// **'An annual dental review gives you a set moment to check teeth and gums and note anything worth mentioning to your vet.'**
  String get careSuggestionDentalWhy;

  /// No description provided for @careSuggestionWellnessWhy.
  ///
  /// In en, this message translates to:
  /// **'A yearly wellness review is a calm checkpoint to confirm vaccines, parasite prevention, and day-to-day health still match your pet\'s needs.'**
  String get careSuggestionWellnessWhy;

  /// No description provided for @careSuggestionCadenceDaily.
  ///
  /// In en, this message translates to:
  /// **'{interval, plural, =1{Every day} other{Every {interval} days}}'**
  String careSuggestionCadenceDaily(int interval);

  /// No description provided for @careSuggestionCadenceWeekly.
  ///
  /// In en, this message translates to:
  /// **'{interval, plural, =1{Every week} other{Every {interval} weeks}}'**
  String careSuggestionCadenceWeekly(int interval);

  /// No description provided for @careSuggestionCadenceMonthly.
  ///
  /// In en, this message translates to:
  /// **'{interval, plural, =1{Every month} other{Every {interval} months}}'**
  String careSuggestionCadenceMonthly(int interval);

  /// No description provided for @careSuggestionCadenceYearly.
  ///
  /// In en, this message translates to:
  /// **'{interval, plural, =1{Every year} other{Every {interval} years}}'**
  String careSuggestionCadenceYearly(int interval);

  /// No description provided for @careSuggestionWhyForPet.
  ///
  /// In en, this message translates to:
  /// **'For {petName}'**
  String careSuggestionWhyForPet(String petName);

  /// No description provided for @careSuggestionWhyRoutineSummary.
  ///
  /// In en, this message translates to:
  /// **'{routine} · {cadence}'**
  String careSuggestionWhyRoutineSummary(String routine, String cadence);

  /// No description provided for @careSafeguardTitle.
  ///
  /// In en, this message translates to:
  /// **'Worth checking with your vet'**
  String get careSafeguardTitle;

  /// No description provided for @careSafeguardWeightTrendDown.
  ///
  /// In en, this message translates to:
  /// **'{petName}\'s weight has been trending down across several measurements. There isn\'t a known weight plan recorded, so it may be worth mentioning this to your vet.'**
  String careSafeguardWeightTrendDown(String petName);

  /// No description provided for @careSafeguardViewChanges.
  ///
  /// In en, this message translates to:
  /// **'View changes'**
  String get careSafeguardViewChanges;

  /// No description provided for @careSafeguardDismiss.
  ///
  /// In en, this message translates to:
  /// **'Dismiss'**
  String get careSafeguardDismiss;

  /// No description provided for @careSafeguardEvidenceTitle.
  ///
  /// In en, this message translates to:
  /// **'What we noticed'**
  String get careSafeguardEvidenceTitle;

  /// No description provided for @careSafeguardEvidenceMeasurementCount.
  ///
  /// In en, this message translates to:
  /// **'{count} weight measurements reviewed'**
  String careSafeguardEvidenceMeasurementCount(int count);

  /// No description provided for @careSafeguardEvidenceTrendDown.
  ///
  /// In en, this message translates to:
  /// **'Weight has been trending down over time'**
  String get careSafeguardEvidenceTrendDown;

  /// No description provided for @careLoadError.
  ///
  /// In en, this message translates to:
  /// **'We couldn\'t load care right now.'**
  String get careLoadError;

  /// No description provided for @careEyebrow.
  ///
  /// In en, this message translates to:
  /// **'Care due today'**
  String get careEyebrow;

  /// No description provided for @dashboardOpenCare.
  ///
  /// In en, this message translates to:
  /// **'Open Care'**
  String get dashboardOpenCare;

  /// No description provided for @petsEyebrow.
  ///
  /// In en, this message translates to:
  /// **'PETS'**
  String get petsEyebrow;

  /// No description provided for @petsNavLabel.
  ///
  /// In en, this message translates to:
  /// **'Pets'**
  String get petsNavLabel;

  /// No description provided for @allCare.
  ///
  /// In en, this message translates to:
  /// **'All care'**
  String get allCare;

  /// No description provided for @careCalendarAgendaTab.
  ///
  /// In en, this message translates to:
  /// **'Agenda'**
  String get careCalendarAgendaTab;

  /// No description provided for @careCalendarCalendarTab.
  ///
  /// In en, this message translates to:
  /// **'Calendar'**
  String get careCalendarCalendarTab;

  /// No description provided for @careCalendarSemanticsLabel.
  ///
  /// In en, this message translates to:
  /// **'Care calendar'**
  String get careCalendarSemanticsLabel;

  /// No description provided for @careCalendarEmptyMonthTitle.
  ///
  /// In en, this message translates to:
  /// **'No care on this month yet'**
  String get careCalendarEmptyMonthTitle;

  /// No description provided for @careCalendarEmptyMonthBody.
  ///
  /// In en, this message translates to:
  /// **'After-it\'s-done care may show few future dates until you mark care done. Use the agenda for what needs attention today.'**
  String get careCalendarEmptyMonthBody;

  /// No description provided for @careCalendarBeforeMonth.
  ///
  /// In en, this message translates to:
  /// **'Before this month'**
  String get careCalendarBeforeMonth;

  /// No description provided for @careCalendarSparseMonthNotice.
  ///
  /// In en, this message translates to:
  /// **'Some care dates depend on when you last marked care done.'**
  String get careCalendarSparseMonthNotice;

  /// No description provided for @careCalendarLoadError.
  ///
  /// In en, this message translates to:
  /// **'Could not load the care calendar. Try again.'**
  String get careCalendarLoadError;

  /// No description provided for @careCalendarCouldntLoadPet.
  ///
  /// In en, this message translates to:
  /// **'Couldn\'t load {petName}'**
  String careCalendarCouldntLoadPet(String petName);

  /// No description provided for @careCalendarDaySheetTitle.
  ///
  /// In en, this message translates to:
  /// **'Care on {date}'**
  String careCalendarDaySheetTitle(String date);

  /// No description provided for @careCalendarAbsenceOverlayDay.
  ///
  /// In en, this message translates to:
  /// **'Away plan window'**
  String get careCalendarAbsenceOverlayDay;

  /// No description provided for @careForPet.
  ///
  /// In en, this message translates to:
  /// **'{petName}\'s care'**
  String careForPet(String petName);

  /// No description provided for @dashboardNavLabel.
  ///
  /// In en, this message translates to:
  /// **'Dashboard'**
  String get dashboardNavLabel;

  /// No description provided for @dashboardNavLabelShort.
  ///
  /// In en, this message translates to:
  /// **'Home'**
  String get dashboardNavLabelShort;

  /// No description provided for @careNavLabel.
  ///
  /// In en, this message translates to:
  /// **'Care'**
  String get careNavLabel;

  /// No description provided for @careNavLabelShort.
  ///
  /// In en, this message translates to:
  /// **'Care'**
  String get careNavLabelShort;

  /// No description provided for @awayNavLabel.
  ///
  /// In en, this message translates to:
  /// **'Away plans'**
  String get awayNavLabel;

  /// No description provided for @awayNavLabelShort.
  ///
  /// In en, this message translates to:
  /// **'Away'**
  String get awayNavLabelShort;

  /// No description provided for @peopleNavLabel.
  ///
  /// In en, this message translates to:
  /// **'Contacts'**
  String get peopleNavLabel;

  /// No description provided for @peopleNavLabelShort.
  ///
  /// In en, this message translates to:
  /// **'Contacts'**
  String get peopleNavLabelShort;

  /// No description provided for @petsNavLabelShort.
  ///
  /// In en, this message translates to:
  /// **'Pets'**
  String get petsNavLabelShort;

  /// No description provided for @accountNavLabelShort.
  ///
  /// In en, this message translates to:
  /// **'Account'**
  String get accountNavLabelShort;

  /// No description provided for @careDueTab.
  ///
  /// In en, this message translates to:
  /// **'Due {count}'**
  String careDueTab(int count);

  /// No description provided for @careSoonTab.
  ///
  /// In en, this message translates to:
  /// **'Soon'**
  String get careSoonTab;

  /// No description provided for @noCareDue.
  ///
  /// In en, this message translates to:
  /// **'Nothing needs care today.'**
  String get noCareDue;

  /// No description provided for @noCareSoon.
  ///
  /// In en, this message translates to:
  /// **'No upcoming care in the current reminder window.'**
  String get noCareSoon;

  /// No description provided for @petCareEmptyCareTitle.
  ///
  /// In en, this message translates to:
  /// **'Start their care routine'**
  String get petCareEmptyCareTitle;

  /// No description provided for @petCareEmptyCareBody.
  ///
  /// In en, this message translates to:
  /// **'Add your first care item to keep track of everyday care, treatments and appointments.'**
  String get petCareEmptyCareBody;

  /// No description provided for @petCareEmptyCareClearTitle.
  ///
  /// In en, this message translates to:
  /// **'All caught up'**
  String get petCareEmptyCareClearTitle;

  /// No description provided for @viewAll.
  ///
  /// In en, this message translates to:
  /// **'View all'**
  String get viewAll;

  /// No description provided for @fosteringSessions.
  ///
  /// In en, this message translates to:
  /// **'Fostering Sessions'**
  String get fosteringSessions;

  /// No description provided for @fosteringSessionsEyebrow.
  ///
  /// In en, this message translates to:
  /// **'FOSTERING SESSIONS'**
  String get fosteringSessionsEyebrow;

  /// No description provided for @allFosteringSessions.
  ///
  /// In en, this message translates to:
  /// **'All fostering sessions'**
  String get allFosteringSessions;

  /// No description provided for @shelters.
  ///
  /// In en, this message translates to:
  /// **'Shelters'**
  String get shelters;

  /// No description provided for @fostering.
  ///
  /// In en, this message translates to:
  /// **'Fostering'**
  String get fostering;

  /// No description provided for @active.
  ///
  /// In en, this message translates to:
  /// **'Active'**
  String get active;

  /// No description provided for @connected.
  ///
  /// In en, this message translates to:
  /// **'Connected'**
  String get connected;

  /// No description provided for @noFosteringSessions.
  ///
  /// In en, this message translates to:
  /// **'No active fostering sessions yet.'**
  String get noFosteringSessions;

  /// No description provided for @petCareEmptyFosteringTitle.
  ///
  /// In en, this message translates to:
  /// **'No fostering sessions right now'**
  String get petCareEmptyFosteringTitle;

  /// No description provided for @petCareEmptyFosteringBody.
  ///
  /// In en, this message translates to:
  /// **'When a new session starts, you\'ll find it here.'**
  String get petCareEmptyFosteringBody;

  /// No description provided for @petCareFosterInviteTitle.
  ///
  /// In en, this message translates to:
  /// **'Make room for one more'**
  String get petCareFosterInviteTitle;

  /// No description provided for @petCareFosterInviteBody.
  ///
  /// In en, this message translates to:
  /// **'Fostering gives a shelter pet a safe place to land while they wait for their next chapter. It can be a small commitment with a huge impact — and a wonderfully rewarding way to help.'**
  String get petCareFosterInviteBody;

  /// No description provided for @findAShelter.
  ///
  /// In en, this message translates to:
  /// **'Find a shelter'**
  String get findAShelter;

  /// No description provided for @petCareLinkedShelterTitle.
  ///
  /// In en, this message translates to:
  /// **'Thank you for being part of their journey'**
  String get petCareLinkedShelterTitle;

  /// No description provided for @petCareLinkedShelterBody.
  ///
  /// In en, this message translates to:
  /// **'By opening your home to a foster pet, you\'re giving shelters more room to help and animals more time, comfort, and care. Your support makes a real difference.'**
  String get petCareLinkedShelterBody;

  /// No description provided for @yourShelters.
  ///
  /// In en, this message translates to:
  /// **'Your shelters'**
  String get yourShelters;

  /// No description provided for @findAnotherShelter.
  ///
  /// In en, this message translates to:
  /// **'Find another shelter'**
  String get findAnotherShelter;

  /// No description provided for @sessionDetailsUnavailable.
  ///
  /// In en, this message translates to:
  /// **'Session details are unavailable until a foster relationship is active.'**
  String get sessionDetailsUnavailable;

  /// No description provided for @activeFosteringCount.
  ///
  /// In en, this message translates to:
  /// **'{count, plural, =1{1 active fostering} other{{count} active fosterings}}'**
  String activeFosteringCount(int count);

  /// No description provided for @tomorrow.
  ///
  /// In en, this message translates to:
  /// **'Tomorrow'**
  String get tomorrow;

  /// No description provided for @thisWeek.
  ///
  /// In en, this message translates to:
  /// **'This Week'**
  String get thisWeek;

  /// No description provided for @later.
  ///
  /// In en, this message translates to:
  /// **'Later'**
  String get later;

  /// No description provided for @completed.
  ///
  /// In en, this message translates to:
  /// **'Completed'**
  String get completed;

  /// No description provided for @groupBy.
  ///
  /// In en, this message translates to:
  /// **'Group by'**
  String get groupBy;

  /// No description provided for @byDueDate.
  ///
  /// In en, this message translates to:
  /// **'By Due Date'**
  String get byDueDate;

  /// No description provided for @byPet.
  ///
  /// In en, this message translates to:
  /// **'By Pet'**
  String get byPet;

  /// No description provided for @bySpecies.
  ///
  /// In en, this message translates to:
  /// **'By Species'**
  String get bySpecies;

  /// No description provided for @exportPdf.
  ///
  /// In en, this message translates to:
  /// **'Export PDF'**
  String get exportPdf;

  /// No description provided for @exportCsv.
  ///
  /// In en, this message translates to:
  /// **'Export CSV'**
  String get exportCsv;

  /// No description provided for @csvExport.
  ///
  /// In en, this message translates to:
  /// **'CSV Export'**
  String get csvExport;

  /// No description provided for @exportFailed.
  ///
  /// In en, this message translates to:
  /// **'Export failed: {error}'**
  String exportFailed(String error);

  /// No description provided for @pdfExportFailed.
  ///
  /// In en, this message translates to:
  /// **'PDF export failed: {error}'**
  String pdfExportFailed(String error);

  /// No description provided for @markedAsDone.
  ///
  /// In en, this message translates to:
  /// **'{name} marked as done'**
  String markedAsDone(String name);

  /// No description provided for @snoozedForDays.
  ///
  /// In en, this message translates to:
  /// **'{name} snoozed for {days} {dayLabel}'**
  String snoozedForDays(String name, int days, String dayLabel);

  /// No description provided for @day.
  ///
  /// In en, this message translates to:
  /// **'day'**
  String get day;

  /// No description provided for @days.
  ///
  /// In en, this message translates to:
  /// **'days'**
  String get days;

  /// No description provided for @entryName.
  ///
  /// In en, this message translates to:
  /// **'Entry Name *'**
  String get entryName;

  /// No description provided for @entryNameRequired.
  ///
  /// In en, this message translates to:
  /// **'Name is required'**
  String get entryNameRequired;

  /// No description provided for @selectPet.
  ///
  /// In en, this message translates to:
  /// **'Select Pet *'**
  String get selectPet;

  /// No description provided for @petRequired.
  ///
  /// In en, this message translates to:
  /// **'Pet is required'**
  String get petRequired;

  /// No description provided for @entryType.
  ///
  /// In en, this message translates to:
  /// **'Type *'**
  String get entryType;

  /// No description provided for @medication.
  ///
  /// In en, this message translates to:
  /// **'Medication'**
  String get medication;

  /// No description provided for @preventive.
  ///
  /// In en, this message translates to:
  /// **'Preventive'**
  String get preventive;

  /// No description provided for @vetVisit.
  ///
  /// In en, this message translates to:
  /// **'Vet Visit'**
  String get vetVisit;

  /// No description provided for @procedure.
  ///
  /// In en, this message translates to:
  /// **'Other'**
  String get procedure;

  /// No description provided for @familyEvent.
  ///
  /// In en, this message translates to:
  /// **'Family Event'**
  String get familyEvent;

  /// No description provided for @dosage.
  ///
  /// In en, this message translates to:
  /// **'Dosage'**
  String get dosage;

  /// No description provided for @frequency.
  ///
  /// In en, this message translates to:
  /// **'Frequency'**
  String get frequency;

  /// No description provided for @doesNotRepeat.
  ///
  /// In en, this message translates to:
  /// **'Does not repeat'**
  String get doesNotRepeat;

  /// No description provided for @daily.
  ///
  /// In en, this message translates to:
  /// **'Day'**
  String get daily;

  /// No description provided for @weekly.
  ///
  /// In en, this message translates to:
  /// **'Week'**
  String get weekly;

  /// No description provided for @monthly.
  ///
  /// In en, this message translates to:
  /// **'Month'**
  String get monthly;

  /// No description provided for @yearly.
  ///
  /// In en, this message translates to:
  /// **'Year'**
  String get yearly;

  /// No description provided for @custom.
  ///
  /// In en, this message translates to:
  /// **'Custom'**
  String get custom;

  /// No description provided for @periodDays.
  ///
  /// In en, this message translates to:
  /// **'Days'**
  String get periodDays;

  /// No description provided for @periodWeeks.
  ///
  /// In en, this message translates to:
  /// **'Weeks'**
  String get periodWeeks;

  /// No description provided for @periodMonths.
  ///
  /// In en, this message translates to:
  /// **'Months'**
  String get periodMonths;

  /// No description provided for @periodYears.
  ///
  /// In en, this message translates to:
  /// **'Years'**
  String get periodYears;

  /// No description provided for @every.
  ///
  /// In en, this message translates to:
  /// **'Every'**
  String get every;

  /// No description provided for @everyPeriod.
  ///
  /// In en, this message translates to:
  /// **'Every {period}'**
  String everyPeriod(String period);

  /// No description provided for @everyNPeriods.
  ///
  /// In en, this message translates to:
  /// **'Every {n} {periods}'**
  String everyNPeriods(int n, String periods);

  /// No description provided for @repeatEndDate.
  ///
  /// In en, this message translates to:
  /// **'Repeat End Date'**
  String get repeatEndDate;

  /// No description provided for @noEndDate.
  ///
  /// In en, this message translates to:
  /// **'No end date'**
  String get noEndDate;

  /// No description provided for @startDate.
  ///
  /// In en, this message translates to:
  /// **'Start Date'**
  String get startDate;

  /// No description provided for @dueDate.
  ///
  /// In en, this message translates to:
  /// **'Due date'**
  String get dueDate;

  /// No description provided for @completedOn.
  ///
  /// In en, this message translates to:
  /// **'Completed on'**
  String get completedOn;

  /// No description provided for @dueOrCompletedRequired.
  ///
  /// In en, this message translates to:
  /// **'Enter a due date, a completed date, or both'**
  String get dueOrCompletedRequired;

  /// No description provided for @recurrenceAnchorTitle.
  ///
  /// In en, this message translates to:
  /// **'Schedule type'**
  String get recurrenceAnchorTitle;

  /// No description provided for @recurrenceFromCompletion.
  ///
  /// In en, this message translates to:
  /// **'After it\'s done'**
  String get recurrenceFromCompletion;

  /// No description provided for @recurrenceFromDueDate.
  ///
  /// In en, this message translates to:
  /// **'Fixed schedule'**
  String get recurrenceFromDueDate;

  /// No description provided for @recurrenceAnchorInfoTitle.
  ///
  /// In en, this message translates to:
  /// **'How does scheduling work?'**
  String get recurrenceAnchorInfoTitle;

  /// No description provided for @recurrenceAnchorInfoBody.
  ///
  /// In en, this message translates to:
  /// **'Example: every 7 days. You mark it done when it\'s Overdue.\n• After it\'s done: the next date is 7 days after you mark it done.\n• Fixed schedule: the next date is 7 days after the original due date, even if you mark it done early or late.'**
  String get recurrenceAnchorInfoBody;

  /// No description provided for @healthEntryFormAdvancedSettings.
  ///
  /// In en, this message translates to:
  /// **'Advanced settings'**
  String get healthEntryFormAdvancedSettings;

  /// No description provided for @markCompleteSheetTitle.
  ///
  /// In en, this message translates to:
  /// **'Mark as completed'**
  String get markCompleteSheetTitle;

  /// No description provided for @markCompleteSheetSubtitle.
  ///
  /// In en, this message translates to:
  /// **'When did this actually happen?'**
  String get markCompleteSheetSubtitle;

  /// No description provided for @eventHistoryLine.
  ///
  /// In en, this message translates to:
  /// **'Due {due}, completed {completed}, recorded {recorded} by {user}'**
  String eventHistoryLine(
    String due,
    String completed,
    String recorded,
    String user,
  );

  /// No description provided for @unknownUser.
  ///
  /// In en, this message translates to:
  /// **'Unknown user'**
  String get unknownUser;

  /// No description provided for @clear.
  ///
  /// In en, this message translates to:
  /// **'Clear'**
  String get clear;

  /// No description provided for @nextDueDate.
  ///
  /// In en, this message translates to:
  /// **'Next Due Date'**
  String get nextDueDate;

  /// No description provided for @notes.
  ///
  /// In en, this message translates to:
  /// **'Notes'**
  String get notes;

  /// No description provided for @healthIssueOptional.
  ///
  /// In en, this message translates to:
  /// **'Health Issue (optional)'**
  String get healthIssueOptional;

  /// No description provided for @none.
  ///
  /// In en, this message translates to:
  /// **'None'**
  String get none;

  /// No description provided for @addHealthEntry2.
  ///
  /// In en, this message translates to:
  /// **'Add care'**
  String get addHealthEntry2;

  /// No description provided for @editEntry.
  ///
  /// In en, this message translates to:
  /// **'Edit Entry'**
  String get editEntry;

  /// No description provided for @saveEntry.
  ///
  /// In en, this message translates to:
  /// **'Save'**
  String get saveEntry;

  /// No description provided for @deleteEntry.
  ///
  /// In en, this message translates to:
  /// **'Delete Entry'**
  String get deleteEntry;

  /// No description provided for @deleteEntryConfirm.
  ///
  /// In en, this message translates to:
  /// **'Are you sure you want to delete this entry?'**
  String get deleteEntryConfirm;

  /// No description provided for @entryCreated.
  ///
  /// In en, this message translates to:
  /// **'Entry created'**
  String get entryCreated;

  /// No description provided for @entryDeleted.
  ///
  /// In en, this message translates to:
  /// **'Entry deleted'**
  String get entryDeleted;

  /// No description provided for @photos.
  ///
  /// In en, this message translates to:
  /// **'Documents'**
  String get photos;

  /// No description provided for @addPhoto.
  ///
  /// In en, this message translates to:
  /// **'Add document'**
  String get addPhoto;

  /// No description provided for @upTo4Photos.
  ///
  /// In en, this message translates to:
  /// **'up to 4 documents (jpg, png, pdf), max 2 MB'**
  String get upTo4Photos;

  /// No description provided for @removePhoto.
  ///
  /// In en, this message translates to:
  /// **'Remove document'**
  String get removePhoto;

  /// No description provided for @failedToPickImage.
  ///
  /// In en, this message translates to:
  /// **'Failed to pick image'**
  String get failedToPickImage;

  /// No description provided for @done.
  ///
  /// In en, this message translates to:
  /// **'Done'**
  String get done;

  /// No description provided for @doneOn.
  ///
  /// In en, this message translates to:
  /// **'Done {date}'**
  String doneOn(String date);

  /// No description provided for @dueLabel.
  ///
  /// In en, this message translates to:
  /// **'Due {date}'**
  String dueLabel(String date);

  /// No description provided for @snooze.
  ///
  /// In en, this message translates to:
  /// **'Snooze'**
  String get snooze;

  /// No description provided for @snoozeEntry.
  ///
  /// In en, this message translates to:
  /// **'Snooze {name}'**
  String snoozeEntry(String name);

  /// No description provided for @snoozeDays.
  ///
  /// In en, this message translates to:
  /// **'{count} {label}'**
  String snoozeDays(int count, String label);

  /// No description provided for @markAsDone.
  ///
  /// In en, this message translates to:
  /// **'Mark as done'**
  String get markAsDone;

  /// No description provided for @whoHasAccessHouseholdTitle.
  ///
  /// In en, this message translates to:
  /// **'Household access'**
  String get whoHasAccessHouseholdTitle;

  /// No description provided for @householdsTitle.
  ///
  /// In en, this message translates to:
  /// **'Households'**
  String get householdsTitle;

  /// No description provided for @householdsEmpty.
  ///
  /// In en, this message translates to:
  /// **'You are not in a household yet. Create one to share pets with people at home.'**
  String get householdsEmpty;

  /// No description provided for @householdCreate.
  ///
  /// In en, this message translates to:
  /// **'Create household'**
  String get householdCreate;

  /// No description provided for @householdCreated.
  ///
  /// In en, this message translates to:
  /// **'Household created'**
  String get householdCreated;

  /// No description provided for @householdNameLabel.
  ///
  /// In en, this message translates to:
  /// **'Household name'**
  String get householdNameLabel;

  /// No description provided for @householdNameRequired.
  ///
  /// In en, this message translates to:
  /// **'Enter a household name'**
  String get householdNameRequired;

  /// No description provided for @householdOrganiserLabel.
  ///
  /// In en, this message translates to:
  /// **'Organiser · Full access'**
  String get householdOrganiserLabel;

  /// No description provided for @householdFullAccessLabel.
  ///
  /// In en, this message translates to:
  /// **'Full access'**
  String get householdFullAccessLabel;

  /// No description provided for @householdCanLogCareLabel.
  ///
  /// In en, this message translates to:
  /// **'Can log care'**
  String get householdCanLogCareLabel;

  /// No description provided for @sharing.
  ///
  /// In en, this message translates to:
  /// **'Sharing'**
  String get sharing;

  /// No description provided for @couldNotLoadSharingInfo.
  ///
  /// In en, this message translates to:
  /// **'Could not load sharing info'**
  String get couldNotLoadSharingInfo;

  /// Supplemental caption when direct or household pet access could not be loaded on the share screen.
  ///
  /// In en, this message translates to:
  /// **'Sharing access is unavailable right now'**
  String get shareAccessUnavailable;

  /// Generic localized message when a sharing mutation fails.
  ///
  /// In en, this message translates to:
  /// **'We couldn\'t update sharing. Try again in a moment.'**
  String get shareUpdateFailed;

  /// Localized message when a sharing action fails because the user is not authenticated.
  ///
  /// In en, this message translates to:
  /// **'Your session expired. Sign in again to continue.'**
  String get shareSessionExpired;

  /// No description provided for @sessionExpired.
  ///
  /// In en, this message translates to:
  /// **'Session expired. Please log in again.'**
  String get sessionExpired;

  /// No description provided for @shareLinkTitle.
  ///
  /// In en, this message translates to:
  /// **'Share Link'**
  String get shareLinkTitle;

  /// No description provided for @shareLinkDescription.
  ///
  /// In en, this message translates to:
  /// **'Share this link so others can view {petName}\'s profile:'**
  String shareLinkDescription(String petName);

  /// No description provided for @linkCopied.
  ///
  /// In en, this message translates to:
  /// **'Link copied to clipboard'**
  String get linkCopied;

  /// No description provided for @copy.
  ///
  /// In en, this message translates to:
  /// **'Copy'**
  String get copy;

  /// No description provided for @sharePet.
  ///
  /// In en, this message translates to:
  /// **'Share Pet'**
  String get sharePet;

  /// No description provided for @noOneHasAccess.
  ///
  /// In en, this message translates to:
  /// **'No one else has access yet'**
  String get noOneHasAccess;

  /// No description provided for @manageAccess.
  ///
  /// In en, this message translates to:
  /// **'Manage user access'**
  String get manageAccess;

  /// No description provided for @removeAccess.
  ///
  /// In en, this message translates to:
  /// **'Remove Access'**
  String get removeAccess;

  /// No description provided for @guardian.
  ///
  /// In en, this message translates to:
  /// **'Guardian'**
  String get guardian;

  /// No description provided for @coParent.
  ///
  /// In en, this message translates to:
  /// **'Co-parent'**
  String get coParent;

  /// No description provided for @hideFromMyPets.
  ///
  /// In en, this message translates to:
  /// **'Hide from my pets'**
  String get hideFromMyPets;

  /// No description provided for @viewOnly.
  ///
  /// In en, this message translates to:
  /// **'View Only'**
  String get viewOnly;

  /// No description provided for @roleLabel.
  ///
  /// In en, this message translates to:
  /// **'Role: {role}'**
  String roleLabel(String role);

  /// No description provided for @acceptAndAdd.
  ///
  /// In en, this message translates to:
  /// **'Accept & Add to My Pets'**
  String get acceptAndAdd;

  /// No description provided for @sharedBy.
  ///
  /// In en, this message translates to:
  /// **'Shared by'**
  String get sharedBy;

  /// No description provided for @shareLinkPending.
  ///
  /// In en, this message translates to:
  /// **'New link pending'**
  String get shareLinkPending;

  /// No description provided for @sharingWithActive.
  ///
  /// In en, this message translates to:
  /// **'Sharing with {userName} active'**
  String sharingWithActive(String userName);

  /// No description provided for @copyLinkAgain.
  ///
  /// In en, this message translates to:
  /// **'Copy link'**
  String get copyLinkAgain;

  /// No description provided for @deleteLink.
  ///
  /// In en, this message translates to:
  /// **'Delete link'**
  String get deleteLink;

  /// No description provided for @deleteShareLinkConfirm.
  ///
  /// In en, this message translates to:
  /// **'Delete this share link? Anyone with the link will no longer be able to use it.'**
  String get deleteShareLinkConfirm;

  /// No description provided for @stopFollowing.
  ///
  /// In en, this message translates to:
  /// **'Stop following'**
  String get stopFollowing;

  /// No description provided for @stopFollowingConfirm.
  ///
  /// In en, this message translates to:
  /// **'Stop following {petName}? The pet will be removed from your list.'**
  String stopFollowingConfirm(String petName);

  /// No description provided for @sharedPetFollowerDescription.
  ///
  /// In en, this message translates to:
  /// **'You are following {petName} via a share link. You can stop following at any time.'**
  String sharedPetFollowerDescription(String petName);

  /// No description provided for @fosterSharingDescription.
  ///
  /// In en, this message translates to:
  /// **'While fostering {petName}, you can share a view-only link with others. You cannot transfer ownership.'**
  String fosterSharingDescription(String petName);

  /// No description provided for @healthIssues.
  ///
  /// In en, this message translates to:
  /// **'Health Issues'**
  String get healthIssues;

  /// No description provided for @addIssue.
  ///
  /// In en, this message translates to:
  /// **'Add Issue'**
  String get addIssue;

  /// No description provided for @editIssue.
  ///
  /// In en, this message translates to:
  /// **'Edit Issue'**
  String get editIssue;

  /// No description provided for @deleteIssue.
  ///
  /// In en, this message translates to:
  /// **'Delete Issue'**
  String get deleteIssue;

  /// No description provided for @deleteIssueConfirm.
  ///
  /// In en, this message translates to:
  /// **'Are you sure you want to delete this health issue?'**
  String get deleteIssueConfirm;

  /// No description provided for @issueTitle.
  ///
  /// In en, this message translates to:
  /// **'Title *'**
  String get issueTitle;

  /// No description provided for @issueTitleRequired.
  ///
  /// In en, this message translates to:
  /// **'Title is required'**
  String get issueTitleRequired;

  /// No description provided for @issueDescription.
  ///
  /// In en, this message translates to:
  /// **'Description'**
  String get issueDescription;

  /// No description provided for @create.
  ///
  /// In en, this message translates to:
  /// **'Create'**
  String get create;

  /// No description provided for @update.
  ///
  /// In en, this message translates to:
  /// **'Update'**
  String get update;

  /// No description provided for @nEvents.
  ///
  /// In en, this message translates to:
  /// **'{count} event(s)'**
  String nEvents(int count);

  /// No description provided for @startDateOptional.
  ///
  /// In en, this message translates to:
  /// **'Start Date'**
  String get startDateOptional;

  /// No description provided for @endDateOptional.
  ///
  /// In en, this message translates to:
  /// **'End Date'**
  String get endDateOptional;

  /// No description provided for @linkedEvents.
  ///
  /// In en, this message translates to:
  /// **'Linked Events'**
  String get linkedEvents;

  /// No description provided for @noLinkedEvents.
  ///
  /// In en, this message translates to:
  /// **'No linked events'**
  String get noLinkedEvents;

  /// No description provided for @addHealthIssue.
  ///
  /// In en, this message translates to:
  /// **'Add health issue'**
  String get addHealthIssue;

  /// No description provided for @vetHealthIssuePromptTitle.
  ///
  /// In en, this message translates to:
  /// **'Was this visit related to a health issue?'**
  String get vetHealthIssuePromptTitle;

  /// No description provided for @vetHealthIssuePromptLinkExisting.
  ///
  /// In en, this message translates to:
  /// **'Link existing issue'**
  String get vetHealthIssuePromptLinkExisting;

  /// No description provided for @vetHealthIssuePromptAddNew.
  ///
  /// In en, this message translates to:
  /// **'Add new issue'**
  String get vetHealthIssuePromptAddNew;

  /// No description provided for @vetHealthIssuePromptNotRelated.
  ///
  /// In en, this message translates to:
  /// **'Not related'**
  String get vetHealthIssuePromptNotRelated;

  /// No description provided for @vetPlannedCompletionHealthIssuePromptTitle.
  ///
  /// In en, this message translates to:
  /// **'Did the vet identify anything new to track?'**
  String get vetPlannedCompletionHealthIssuePromptTitle;

  /// No description provided for @vetHealthIssuePromptNo.
  ///
  /// In en, this message translates to:
  /// **'No'**
  String get vetHealthIssuePromptNo;

  /// No description provided for @vetHealthIssuePlanNextVisit.
  ///
  /// In en, this message translates to:
  /// **'Plan the next visit'**
  String get vetHealthIssuePlanNextVisit;

  /// No description provided for @healthIssueQuickPickInjury.
  ///
  /// In en, this message translates to:
  /// **'Injury or illness'**
  String get healthIssueQuickPickInjury;

  /// No description provided for @healthIssueQuickPickDental.
  ///
  /// In en, this message translates to:
  /// **'Dental problem'**
  String get healthIssueQuickPickDental;

  /// No description provided for @healthIssueQuickPickNeutering.
  ///
  /// In en, this message translates to:
  /// **'Neutering / spay'**
  String get healthIssueQuickPickNeutering;

  /// No description provided for @healthIssueQuickPickOther.
  ///
  /// In en, this message translates to:
  /// **'Other'**
  String get healthIssueQuickPickOther;

  /// No description provided for @healthIssueSelectTitle.
  ///
  /// In en, this message translates to:
  /// **'Select a health issue'**
  String get healthIssueSelectTitle;

  /// No description provided for @healthIssueLinked.
  ///
  /// In en, this message translates to:
  /// **'Health issue linked'**
  String get healthIssueLinked;

  /// No description provided for @healthIssueLinkFailed.
  ///
  /// In en, this message translates to:
  /// **'Could not link health issue'**
  String get healthIssueLinkFailed;

  /// No description provided for @issueDescriptionRequired.
  ///
  /// In en, this message translates to:
  /// **'Description is required'**
  String get issueDescriptionRequired;

  /// No description provided for @issueSince.
  ///
  /// In en, this message translates to:
  /// **'Issue since'**
  String get issueSince;

  /// No description provided for @issueResolved.
  ///
  /// In en, this message translates to:
  /// **'Issue resolved'**
  String get issueResolved;

  /// No description provided for @issueStatusLabel.
  ///
  /// In en, this message translates to:
  /// **'Status'**
  String get issueStatusLabel;

  /// No description provided for @issueStatusOpen.
  ///
  /// In en, this message translates to:
  /// **'Open'**
  String get issueStatusOpen;

  /// No description provided for @issueStatusResolved.
  ///
  /// In en, this message translates to:
  /// **'Resolved'**
  String get issueStatusResolved;

  /// No description provided for @reopenIssue.
  ///
  /// In en, this message translates to:
  /// **'Reopen issue'**
  String get reopenIssue;

  /// No description provided for @issueReopenedNote.
  ///
  /// In en, this message translates to:
  /// **'Issue previously closed on {closedDate} and reopened on {reopenedDate}'**
  String issueReopenedNote(String closedDate, String reopenedDate);

  /// No description provided for @linkEvent.
  ///
  /// In en, this message translates to:
  /// **'Link event'**
  String get linkEvent;

  /// No description provided for @showMore.
  ///
  /// In en, this message translates to:
  /// **'Show more'**
  String get showMore;

  /// No description provided for @addPetTitle.
  ///
  /// In en, this message translates to:
  /// **'Add Pet'**
  String get addPetTitle;

  /// No description provided for @editPetTitle.
  ///
  /// In en, this message translates to:
  /// **'Edit Pet'**
  String get editPetTitle;

  /// No description provided for @editPetNamed.
  ///
  /// In en, this message translates to:
  /// **'Edit {petName}'**
  String editPetNamed(String petName);

  /// No description provided for @petName.
  ///
  /// In en, this message translates to:
  /// **'Name *'**
  String get petName;

  /// No description provided for @petNameRequired.
  ///
  /// In en, this message translates to:
  /// **'Name is required'**
  String get petNameRequired;

  /// No description provided for @petPhotoTooLarge.
  ///
  /// In en, this message translates to:
  /// **'Photo must be 2 MB or smaller'**
  String get petPhotoTooLarge;

  /// No description provided for @petPhotoUnsupportedType.
  ///
  /// In en, this message translates to:
  /// **'Only JPG, PNG, and WebP images are allowed'**
  String get petPhotoUnsupportedType;

  /// No description provided for @petPhotoUploadFailed.
  ///
  /// In en, this message translates to:
  /// **'Photo upload failed. Please try again.'**
  String get petPhotoUploadFailed;

  /// No description provided for @petPhotoNetworkError.
  ///
  /// In en, this message translates to:
  /// **'Could not reach the server. Check your connection and try again.'**
  String get petPhotoNetworkError;

  /// No description provided for @petPhotoUnauthorized.
  ///
  /// In en, this message translates to:
  /// **'Your session expired. Sign in again and retry.'**
  String get petPhotoUnauthorized;

  /// No description provided for @petPhotoPickFailed.
  ///
  /// In en, this message translates to:
  /// **'Could not open the photo picker. Please try again.'**
  String get petPhotoPickFailed;

  /// No description provided for @petSaveFailed.
  ///
  /// In en, this message translates to:
  /// **'Failed to save pet. Please try again.'**
  String get petSaveFailed;

  /// No description provided for @petSexLabel.
  ///
  /// In en, this message translates to:
  /// **'Sex'**
  String get petSexLabel;

  /// No description provided for @petSexFemale.
  ///
  /// In en, this message translates to:
  /// **'Female'**
  String get petSexFemale;

  /// No description provided for @petSexMale.
  ///
  /// In en, this message translates to:
  /// **'Male'**
  String get petSexMale;

  /// No description provided for @petSexUnknown.
  ///
  /// In en, this message translates to:
  /// **'Unknown'**
  String get petSexUnknown;

  /// No description provided for @petSpeciesMore.
  ///
  /// In en, this message translates to:
  /// **'More species'**
  String get petSpeciesMore;

  /// No description provided for @petSpeciesMoreTitle.
  ///
  /// In en, this message translates to:
  /// **'Choose species'**
  String get petSpeciesMoreTitle;

  /// No description provided for @petNeuterYes.
  ///
  /// In en, this message translates to:
  /// **'Yes'**
  String get petNeuterYes;

  /// No description provided for @petNeuterNo.
  ///
  /// In en, this message translates to:
  /// **'No'**
  String get petNeuterNo;

  /// No description provided for @petNeuterUnknown.
  ///
  /// In en, this message translates to:
  /// **'Unknown'**
  String get petNeuterUnknown;

  /// No description provided for @petNeuterNotApplicable.
  ///
  /// In en, this message translates to:
  /// **'Not applicable'**
  String get petNeuterNotApplicable;

  /// No description provided for @petNeuterSubtitle.
  ///
  /// In en, this message translates to:
  /// **'Helps track health reminders for mammals'**
  String get petNeuterSubtitle;

  /// No description provided for @petNeuterTooltip.
  ///
  /// In en, this message translates to:
  /// **'Whether your pet has been surgically sterilised. Recording the date helps your vet track recovery.'**
  String get petNeuterTooltip;

  /// No description provided for @petNeuterQuestionA11y.
  ///
  /// In en, this message translates to:
  /// **'Neutered or spayed?'**
  String get petNeuterQuestionA11y;

  /// No description provided for @petFormSelectDate.
  ///
  /// In en, this message translates to:
  /// **'Select date'**
  String get petFormSelectDate;

  /// No description provided for @petFormBasicDetails.
  ///
  /// In en, this message translates to:
  /// **'Basic details'**
  String get petFormBasicDetails;

  /// No description provided for @petFormHealthDetails.
  ///
  /// In en, this message translates to:
  /// **'Health details'**
  String get petFormHealthDetails;

  /// No description provided for @petFormAbout.
  ///
  /// In en, this message translates to:
  /// **'About'**
  String get petFormAbout;

  /// No description provided for @petFormCareAndRecords.
  ///
  /// In en, this message translates to:
  /// **'Care & records'**
  String get petFormCareAndRecords;

  /// No description provided for @petFormSaveChanges.
  ///
  /// In en, this message translates to:
  /// **'Save changes'**
  String get petFormSaveChanges;

  /// No description provided for @petFormChangePhoto.
  ///
  /// In en, this message translates to:
  /// **'Change photo'**
  String get petFormChangePhoto;

  /// No description provided for @petFormPetSaved.
  ///
  /// In en, this message translates to:
  /// **'Pet saved'**
  String get petFormPetSaved;

  /// No description provided for @formUnsavedTitle.
  ///
  /// In en, this message translates to:
  /// **'Discard changes?'**
  String get formUnsavedTitle;

  /// No description provided for @formUnsavedBody.
  ///
  /// In en, this message translates to:
  /// **'You have unsaved changes. Leave without saving?'**
  String get formUnsavedBody;

  /// No description provided for @formDiscard.
  ///
  /// In en, this message translates to:
  /// **'Discard'**
  String get formDiscard;

  /// Hint when Save stays disabled because the form has no edits yet.
  ///
  /// In en, this message translates to:
  /// **'Make a change to save.'**
  String get formSaveBlockedNoChanges;

  /// Hint when Save stays disabled until a pet is selected.
  ///
  /// In en, this message translates to:
  /// **'Select at least one pet to save.'**
  String get formSaveBlockedSelectPet;

  /// Hint when Save stays disabled until a required name field is filled.
  ///
  /// In en, this message translates to:
  /// **'Enter a name to save.'**
  String get formSaveBlockedNameRequired;

  /// No description provided for @petFormUnsavedTitle.
  ///
  /// In en, this message translates to:
  /// **'Discard changes?'**
  String get petFormUnsavedTitle;

  /// No description provided for @petFormUnsavedBody.
  ///
  /// In en, this message translates to:
  /// **'You have unsaved changes to this pet profile.'**
  String get petFormUnsavedBody;

  /// No description provided for @petFormDiscard.
  ///
  /// In en, this message translates to:
  /// **'Discard'**
  String get petFormDiscard;

  /// No description provided for @petFormDangerZone.
  ///
  /// In en, this message translates to:
  /// **'Danger zone'**
  String get petFormDangerZone;

  /// No description provided for @healthEntryFormWhatAndWho.
  ///
  /// In en, this message translates to:
  /// **'What & who'**
  String get healthEntryFormWhatAndWho;

  /// No description provided for @healthEntryFormSchedule.
  ///
  /// In en, this message translates to:
  /// **'Schedule'**
  String get healthEntryFormSchedule;

  /// No description provided for @healthEntryFormDatesReminders.
  ///
  /// In en, this message translates to:
  /// **'Dates & reminders'**
  String get healthEntryFormDatesReminders;

  /// No description provided for @healthEntryFormNotesDocuments.
  ///
  /// In en, this message translates to:
  /// **'Notes & documents'**
  String get healthEntryFormNotesDocuments;

  /// No description provided for @vetFormContactDetails.
  ///
  /// In en, this message translates to:
  /// **'Contact details'**
  String get vetFormContactDetails;

  /// No description provided for @vetFormNotesSection.
  ///
  /// In en, this message translates to:
  /// **'Notes'**
  String get vetFormNotesSection;

  /// No description provided for @vetFormSaveChanges.
  ///
  /// In en, this message translates to:
  /// **'Save changes'**
  String get vetFormSaveChanges;

  /// No description provided for @clearDate.
  ///
  /// In en, this message translates to:
  /// **'Clear date'**
  String get clearDate;

  /// No description provided for @aboutPetNamed.
  ///
  /// In en, this message translates to:
  /// **'About {petName}'**
  String aboutPetNamed(String petName);

  /// No description provided for @petInvalidWeight.
  ///
  /// In en, this message translates to:
  /// **'Invalid weight'**
  String get petInvalidWeight;

  /// No description provided for @removeWeightEntry.
  ///
  /// In en, this message translates to:
  /// **'Remove weight entry'**
  String get removeWeightEntry;

  /// No description provided for @species.
  ///
  /// In en, this message translates to:
  /// **'Species *'**
  String get species;

  /// No description provided for @speciesRequired.
  ///
  /// In en, this message translates to:
  /// **'Species is required'**
  String get speciesRequired;

  /// No description provided for @breed.
  ///
  /// In en, this message translates to:
  /// **'Breed'**
  String get breed;

  /// No description provided for @gender.
  ///
  /// In en, this message translates to:
  /// **'Gender'**
  String get gender;

  /// No description provided for @male.
  ///
  /// In en, this message translates to:
  /// **'Male'**
  String get male;

  /// No description provided for @female.
  ///
  /// In en, this message translates to:
  /// **'Female'**
  String get female;

  /// No description provided for @dateOfBirth.
  ///
  /// In en, this message translates to:
  /// **'Date of Birth'**
  String get dateOfBirth;

  /// No description provided for @weight.
  ///
  /// In en, this message translates to:
  /// **'Weight'**
  String get weight;

  /// No description provided for @weightReferenceValueLabel.
  ///
  /// In en, this message translates to:
  /// **'Reference weight'**
  String get weightReferenceValueLabel;

  /// No description provided for @weightReferenceValueHelper.
  ///
  /// In en, this message translates to:
  /// **'Target or baseline weight for a vet-supervised plan (kg)'**
  String get weightReferenceValueHelper;

  /// No description provided for @weightReferenceAuthorityLabel.
  ///
  /// In en, this message translates to:
  /// **'Reference source'**
  String get weightReferenceAuthorityLabel;

  /// No description provided for @weightReferenceAuthorityNone.
  ///
  /// In en, this message translates to:
  /// **'None'**
  String get weightReferenceAuthorityNone;

  /// No description provided for @weightReferenceAuthorityVetTarget.
  ///
  /// In en, this message translates to:
  /// **'Vet target'**
  String get weightReferenceAuthorityVetTarget;

  /// No description provided for @weightReferenceAuthorityGuardianReference.
  ///
  /// In en, this message translates to:
  /// **'Guardian reference'**
  String get weightReferenceAuthorityGuardianReference;

  /// No description provided for @weightReferenceAuthorityHistoricalBaseline.
  ///
  /// In en, this message translates to:
  /// **'Historical baseline'**
  String get weightReferenceAuthorityHistoricalBaseline;

  /// No description provided for @weightManagementContextLabel.
  ///
  /// In en, this message translates to:
  /// **'Weight management'**
  String get weightManagementContextLabel;

  /// No description provided for @weightManagementContextHelper.
  ///
  /// In en, this message translates to:
  /// **'Is this weight change already being managed?'**
  String get weightManagementContextHelper;

  /// No description provided for @weightManagementContextNone.
  ///
  /// In en, this message translates to:
  /// **'Not sure / not managed'**
  String get weightManagementContextNone;

  /// No description provided for @weightManagementContextVetManaged.
  ///
  /// In en, this message translates to:
  /// **'Yes, with my vet'**
  String get weightManagementContextVetManaged;

  /// No description provided for @weightManagementContextCarePlan.
  ///
  /// In en, this message translates to:
  /// **'Yes, as part of a care plan'**
  String get weightManagementContextCarePlan;

  /// No description provided for @weightManagementContextTreatmentRelated.
  ///
  /// In en, this message translates to:
  /// **'Related to treatment'**
  String get weightManagementContextTreatmentRelated;

  /// No description provided for @petBio.
  ///
  /// In en, this message translates to:
  /// **'Bio'**
  String get petBio;

  /// No description provided for @insurance.
  ///
  /// In en, this message translates to:
  /// **'Insurance'**
  String get insurance;

  /// No description provided for @savePet.
  ///
  /// In en, this message translates to:
  /// **'Save Pet'**
  String get savePet;

  /// No description provided for @deletePet.
  ///
  /// In en, this message translates to:
  /// **'Delete Pet'**
  String get deletePet;

  /// No description provided for @deletePetConfirm.
  ///
  /// In en, this message translates to:
  /// **'Are you sure you want to delete {name}? This cannot be undone.'**
  String deletePetConfirm(String name);

  /// No description provided for @petDeleted.
  ///
  /// In en, this message translates to:
  /// **'{name} deleted'**
  String petDeleted(String name);

  /// No description provided for @neuteredSpayedDate.
  ///
  /// In en, this message translates to:
  /// **'Neutered / Spayed Date'**
  String get neuteredSpayedDate;

  /// No description provided for @idMicrochip.
  ///
  /// In en, this message translates to:
  /// **'ID / Microchip'**
  String get idMicrochip;

  /// No description provided for @speciesDog.
  ///
  /// In en, this message translates to:
  /// **'Dog'**
  String get speciesDog;

  /// No description provided for @speciesCat.
  ///
  /// In en, this message translates to:
  /// **'Cat'**
  String get speciesCat;

  /// No description provided for @speciesBird.
  ///
  /// In en, this message translates to:
  /// **'Bird'**
  String get speciesBird;

  /// No description provided for @speciesFish.
  ///
  /// In en, this message translates to:
  /// **'Fish'**
  String get speciesFish;

  /// No description provided for @speciesRabbit.
  ///
  /// In en, this message translates to:
  /// **'Rabbit'**
  String get speciesRabbit;

  /// No description provided for @speciesHamster.
  ///
  /// In en, this message translates to:
  /// **'Hamster'**
  String get speciesHamster;

  /// No description provided for @speciesFerret.
  ///
  /// In en, this message translates to:
  /// **'Ferret'**
  String get speciesFerret;

  /// No description provided for @speciesHorsePoney.
  ///
  /// In en, this message translates to:
  /// **'Horse / Poney'**
  String get speciesHorsePoney;

  /// No description provided for @speciesOther.
  ///
  /// In en, this message translates to:
  /// **'Other'**
  String get speciesOther;

  /// No description provided for @notificationSettings.
  ///
  /// In en, this message translates to:
  /// **'Notification Settings'**
  String get notificationSettings;

  /// No description provided for @inAppNotifications.
  ///
  /// In en, this message translates to:
  /// **'In-App Notifications'**
  String get inAppNotifications;

  /// No description provided for @overdueAlerts.
  ///
  /// In en, this message translates to:
  /// **'Overdue Alerts'**
  String get overdueAlerts;

  /// No description provided for @dueSoonAlerts.
  ///
  /// In en, this message translates to:
  /// **'Due Soon Alerts'**
  String get dueSoonAlerts;

  /// No description provided for @completedAlerts.
  ///
  /// In en, this message translates to:
  /// **'Completed Alerts'**
  String get completedAlerts;

  /// No description provided for @emailReminders.
  ///
  /// In en, this message translates to:
  /// **'Email Reminders'**
  String get emailReminders;

  /// No description provided for @emailNotifications.
  ///
  /// In en, this message translates to:
  /// **'Email Notifications'**
  String get emailNotifications;

  /// No description provided for @reminderDaysBefore.
  ///
  /// In en, this message translates to:
  /// **'Reminder Days Before'**
  String get reminderDaysBefore;

  /// No description provided for @mutedPets.
  ///
  /// In en, this message translates to:
  /// **'Muted Pets'**
  String get mutedPets;

  /// No description provided for @saveSettings.
  ///
  /// In en, this message translates to:
  /// **'Save Settings'**
  String get saveSettings;

  /// No description provided for @settingsSaved.
  ///
  /// In en, this message translates to:
  /// **'Settings saved'**
  String get settingsSaved;

  /// No description provided for @noNotifications.
  ///
  /// In en, this message translates to:
  /// **'No notifications'**
  String get noNotifications;

  /// No description provided for @markAllRead.
  ///
  /// In en, this message translates to:
  /// **'Mark all as read'**
  String get markAllRead;

  /// No description provided for @notificationsMarkedRead.
  ///
  /// In en, this message translates to:
  /// **'All marked as read'**
  String get notificationsMarkedRead;

  /// No description provided for @notificationsMarkReadFailed.
  ///
  /// In en, this message translates to:
  /// **'Could not mark notifications as read. Try again.'**
  String get notificationsMarkReadFailed;

  /// No description provided for @notificationOpenInbox.
  ///
  /// In en, this message translates to:
  /// **'Open full inbox'**
  String get notificationOpenInbox;

  /// No description provided for @notificationSettingsTooltip.
  ///
  /// In en, this message translates to:
  /// **'Notification settings'**
  String get notificationSettingsTooltip;

  /// No description provided for @dueSoonAlertsLabel.
  ///
  /// In en, this message translates to:
  /// **'Due Soon Alerts'**
  String get dueSoonAlertsLabel;

  /// No description provided for @generalLabel.
  ///
  /// In en, this message translates to:
  /// **'General'**
  String get generalLabel;

  /// No description provided for @addVet.
  ///
  /// In en, this message translates to:
  /// **'Add Vet'**
  String get addVet;

  /// No description provided for @editVet.
  ///
  /// In en, this message translates to:
  /// **'Edit Vet'**
  String get editVet;

  /// No description provided for @addNewVet.
  ///
  /// In en, this message translates to:
  /// **'Add a new veterinarian'**
  String get addNewVet;

  /// No description provided for @backToVets.
  ///
  /// In en, this message translates to:
  /// **'Back to veterinarians'**
  String get backToVets;

  /// No description provided for @vetName.
  ///
  /// In en, this message translates to:
  /// **'Name *'**
  String get vetName;

  /// No description provided for @vetNameRequired.
  ///
  /// In en, this message translates to:
  /// **'Name is required'**
  String get vetNameRequired;

  /// No description provided for @phone.
  ///
  /// In en, this message translates to:
  /// **'Phone'**
  String get phone;

  /// No description provided for @vetEmail.
  ///
  /// In en, this message translates to:
  /// **'Email'**
  String get vetEmail;

  /// No description provided for @website.
  ///
  /// In en, this message translates to:
  /// **'Website'**
  String get website;

  /// No description provided for @address.
  ///
  /// In en, this message translates to:
  /// **'Address'**
  String get address;

  /// No description provided for @vetNotes.
  ///
  /// In en, this message translates to:
  /// **'Notes'**
  String get vetNotes;

  /// No description provided for @deleteVet.
  ///
  /// In en, this message translates to:
  /// **'Delete Vet'**
  String get deleteVet;

  /// No description provided for @deleteVetConfirm.
  ///
  /// In en, this message translates to:
  /// **'Are you sure you want to delete {name}?'**
  String deleteVetConfirm(String name);

  /// No description provided for @noVetsYet.
  ///
  /// In en, this message translates to:
  /// **'No veterinarians yet'**
  String get noVetsYet;

  /// No description provided for @failedToLoadVets.
  ///
  /// In en, this message translates to:
  /// **'Failed to load vets: {error}'**
  String failedToLoadVets(String error);

  /// No description provided for @failedToLoadVet.
  ///
  /// In en, this message translates to:
  /// **'Failed to load vet: {error}'**
  String failedToLoadVet(String error);

  /// No description provided for @vetOptions.
  ///
  /// In en, this message translates to:
  /// **'Vet options'**
  String get vetOptions;

  /// No description provided for @linkedPets.
  ///
  /// In en, this message translates to:
  /// **'Linked Pets'**
  String get linkedPets;

  /// No description provided for @couldNotLoadPets.
  ///
  /// In en, this message translates to:
  /// **'Could not load pets: {error}'**
  String couldNotLoadPets(String error);

  /// No description provided for @noPetsAddFirst.
  ///
  /// In en, this message translates to:
  /// **'No pets yet. Add pets first to link them.'**
  String get noPetsAddFirst;

  /// No description provided for @unlink.
  ///
  /// In en, this message translates to:
  /// **'Unlink'**
  String get unlink;

  /// No description provided for @link.
  ///
  /// In en, this message translates to:
  /// **'Link'**
  String get link;

  /// No description provided for @availablePets.
  ///
  /// In en, this message translates to:
  /// **'Available pets:'**
  String get availablePets;

  /// No description provided for @subscriptionTitle.
  ///
  /// In en, this message translates to:
  /// **'Subscription'**
  String get subscriptionTitle;

  /// No description provided for @welcomeUnlimited.
  ///
  /// In en, this message translates to:
  /// **'Welcome to AgathaTrack Unlimited!'**
  String get welcomeUnlimited;

  /// No description provided for @purchaseFailed.
  ///
  /// In en, this message translates to:
  /// **'Purchase failed: {error}'**
  String purchaseFailed(String error);

  /// No description provided for @purchasesRestored.
  ///
  /// In en, this message translates to:
  /// **'Purchases restored successfully'**
  String get purchasesRestored;

  /// No description provided for @couldNotRestore.
  ///
  /// In en, this message translates to:
  /// **'Could not restore purchases: {error}'**
  String couldNotRestore(String error);

  /// No description provided for @restorePurchases.
  ///
  /// In en, this message translates to:
  /// **'Restore Purchases'**
  String get restorePurchases;

  /// No description provided for @manageSubscription.
  ///
  /// In en, this message translates to:
  /// **'Manage Subscription'**
  String get manageSubscription;

  /// No description provided for @subscribe.
  ///
  /// In en, this message translates to:
  /// **'Subscribe'**
  String get subscribe;

  /// No description provided for @loadPlans.
  ///
  /// In en, this message translates to:
  /// **'Load Plans'**
  String get loadPlans;

  /// No description provided for @subscriptionPlansUnavailable.
  ///
  /// In en, this message translates to:
  /// **'Subscription plans aren\'t available right now. Try again in a moment.'**
  String get subscriptionPlansUnavailable;

  /// No description provided for @subscriptionStatusActiveSemantic.
  ///
  /// In en, this message translates to:
  /// **'Active subscription'**
  String get subscriptionStatusActiveSemantic;

  /// No description provided for @subscriptionStatusFreeSemantic.
  ///
  /// In en, this message translates to:
  /// **'Free plan'**
  String get subscriptionStatusFreeSemantic;

  /// No description provided for @subscriptionProductNameUnlimited.
  ///
  /// In en, this message translates to:
  /// **'AgathaTrack Unlimited'**
  String get subscriptionProductNameUnlimited;

  /// No description provided for @subscriptionProductNameFree.
  ///
  /// In en, this message translates to:
  /// **'Free Plan'**
  String get subscriptionProductNameFree;

  /// No description provided for @subscriptionBodyUnlimited.
  ///
  /// In en, this message translates to:
  /// **'You have full access to all features.'**
  String get subscriptionBodyUnlimited;

  /// No description provided for @subscriptionBodyFree.
  ///
  /// In en, this message translates to:
  /// **'Upgrade to unlock all features.'**
  String get subscriptionBodyFree;

  /// No description provided for @subscriptionRenewsOn.
  ///
  /// In en, this message translates to:
  /// **'Renews on {date}'**
  String subscriptionRenewsOn(String date);

  /// No description provided for @subscriptionActiveUntil.
  ///
  /// In en, this message translates to:
  /// **'Active until {date}'**
  String subscriptionActiveUntil(String date);

  /// No description provided for @subscriptionPeriodPerMonth.
  ///
  /// In en, this message translates to:
  /// **'per month'**
  String get subscriptionPeriodPerMonth;

  /// No description provided for @subscriptionPeriodPerYear.
  ///
  /// In en, this message translates to:
  /// **'per year'**
  String get subscriptionPeriodPerYear;

  /// No description provided for @subscriptionPeriodPerWeek.
  ///
  /// In en, this message translates to:
  /// **'per week'**
  String get subscriptionPeriodPerWeek;

  /// No description provided for @subscriptionPeriodLifetime.
  ///
  /// In en, this message translates to:
  /// **'one-time purchase'**
  String get subscriptionPeriodLifetime;

  /// No description provided for @subscriptionPeriodBillingPeriod.
  ///
  /// In en, this message translates to:
  /// **'per billing period'**
  String get subscriptionPeriodBillingPeriod;

  /// No description provided for @subscriptionCadenceDays.
  ///
  /// In en, this message translates to:
  /// **'{count, plural, =1{per day} other{every {count} days}}'**
  String subscriptionCadenceDays(int count);

  /// No description provided for @subscriptionCadenceWeeks.
  ///
  /// In en, this message translates to:
  /// **'{count, plural, =1{per week} other{every {count} weeks}}'**
  String subscriptionCadenceWeeks(int count);

  /// No description provided for @subscriptionCadenceMonths.
  ///
  /// In en, this message translates to:
  /// **'{count, plural, =1{per month} other{every {count} months}}'**
  String subscriptionCadenceMonths(int count);

  /// No description provided for @subscriptionCadenceYears.
  ///
  /// In en, this message translates to:
  /// **'{count, plural, =1{per year} other{every {count} years}}'**
  String subscriptionCadenceYears(int count);

  /// No description provided for @subscriptionOneTimeDisclosure.
  ///
  /// In en, this message translates to:
  /// **'One-time purchase. Access continues for the lifetime of the product; no automatic renewal.'**
  String get subscriptionOneTimeDisclosure;

  /// No description provided for @subscriptionCancelDisclosureWeb.
  ///
  /// In en, this message translates to:
  /// **'Cancel from your AgathaTrack account subscription settings before the next billing date to avoid being charged.'**
  String get subscriptionCancelDisclosureWeb;

  /// No description provided for @subscriptionIntroPeriodUnknown.
  ///
  /// In en, this message translates to:
  /// **'the introductory period shown at checkout'**
  String get subscriptionIntroPeriodUnknown;

  /// No description provided for @subscriptionFallbackLifetime.
  ///
  /// In en, this message translates to:
  /// **'Lifetime'**
  String get subscriptionFallbackLifetime;

  /// No description provided for @subscriptionFallbackMonthly.
  ///
  /// In en, this message translates to:
  /// **'Monthly'**
  String get subscriptionFallbackMonthly;

  /// No description provided for @subscriptionFallbackYearly.
  ///
  /// In en, this message translates to:
  /// **'Yearly'**
  String get subscriptionFallbackYearly;

  /// No description provided for @subscriptionBestValue.
  ///
  /// In en, this message translates to:
  /// **'Best Value'**
  String get subscriptionBestValue;

  /// No description provided for @subscriptionAutoRenewDisclosure.
  ///
  /// In en, this message translates to:
  /// **'This subscription renews automatically each billing period until you cancel.'**
  String get subscriptionAutoRenewDisclosure;

  /// No description provided for @subscriptionCancelDisclosure.
  ///
  /// In en, this message translates to:
  /// **'Cancel in your app store account before the next billing date to avoid being charged.'**
  String get subscriptionCancelDisclosure;

  /// No description provided for @subscriptionIntroDays.
  ///
  /// In en, this message translates to:
  /// **'{count, plural, =1{1 day} other{{count} days}}'**
  String subscriptionIntroDays(int count);

  /// No description provided for @subscriptionIntroWeeks.
  ///
  /// In en, this message translates to:
  /// **'{count, plural, =1{1 week} other{{count} weeks}}'**
  String subscriptionIntroWeeks(int count);

  /// No description provided for @subscriptionIntroMonths.
  ///
  /// In en, this message translates to:
  /// **'{count, plural, =1{1 month} other{{count} months}}'**
  String subscriptionIntroMonths(int count);

  /// No description provided for @subscriptionIntroYears.
  ///
  /// In en, this message translates to:
  /// **'{count, plural, =1{1 year} other{{count} years}}'**
  String subscriptionIntroYears(int count);

  /// No description provided for @subscriptionTrialDisclosure.
  ///
  /// In en, this message translates to:
  /// **'Introductory offer: {introPrice} for {introPeriod}, then {recurringPrice} per billing period.'**
  String subscriptionTrialDisclosure(
    String introPrice,
    String introPeriod,
    String recurringPrice,
  );

  /// No description provided for @subscriptionManagementUnavailable.
  ///
  /// In en, this message translates to:
  /// **'Subscription management isn\'t available on this device.'**
  String get subscriptionManagementUnavailable;

  /// No description provided for @subscriptionManagementOpenFailed.
  ///
  /// In en, this message translates to:
  /// **'We couldn\'t open subscription management. Copy this link to open it in your browser:'**
  String get subscriptionManagementOpenFailed;

  /// No description provided for @externalLinkOpenFailed.
  ///
  /// In en, this message translates to:
  /// **'We couldn\'t open that link. Copy it to open in your browser:'**
  String get externalLinkOpenFailed;

  /// No description provided for @subscriptionPurchaseFailed.
  ///
  /// In en, this message translates to:
  /// **'Purchase didn\'t complete. Try again, or restore an existing purchase.'**
  String get subscriptionPurchaseFailed;

  /// No description provided for @subscriptionRestoreFailed.
  ///
  /// In en, this message translates to:
  /// **'We couldn\'t restore purchases. Try again in a moment.'**
  String get subscriptionRestoreFailed;

  /// No description provided for @subscriptionNothingToRestore.
  ///
  /// In en, this message translates to:
  /// **'No purchases were found for this account.'**
  String get subscriptionNothingToRestore;

  /// No description provided for @subscriptionPurchasePending.
  ///
  /// In en, this message translates to:
  /// **'Your purchase is processing. If access doesn\'t appear soon, try Restore purchases.'**
  String get subscriptionPurchasePending;

  /// No description provided for @subscriptionFeatureUnlimitedTitle.
  ///
  /// In en, this message translates to:
  /// **'AgathaTrack Unlimited'**
  String get subscriptionFeatureUnlimitedTitle;

  /// No description provided for @subscriptionFeatureProfiles.
  ///
  /// In en, this message translates to:
  /// **'Unlimited pet profiles'**
  String get subscriptionFeatureProfiles;

  /// No description provided for @subscriptionFeatureHealth.
  ///
  /// In en, this message translates to:
  /// **'Full health tracking'**
  String get subscriptionFeatureHealth;

  /// No description provided for @subscriptionFeatureSharing.
  ///
  /// In en, this message translates to:
  /// **'Pet sharing with family'**
  String get subscriptionFeatureSharing;

  /// No description provided for @subscriptionFeaturePdf.
  ///
  /// In en, this message translates to:
  /// **'PDF report generation'**
  String get subscriptionFeaturePdf;

  /// No description provided for @subscriptionFeatureReminders.
  ///
  /// In en, this message translates to:
  /// **'Health reminders'**
  String get subscriptionFeatureReminders;

  /// No description provided for @subscriptionFeatureSupport.
  ///
  /// In en, this message translates to:
  /// **'Priority support'**
  String get subscriptionFeatureSupport;

  /// No description provided for @petReport.
  ///
  /// In en, this message translates to:
  /// **'Pet Report'**
  String get petReport;

  /// No description provided for @chooseSections.
  ///
  /// In en, this message translates to:
  /// **'Choose which sections to include'**
  String get chooseSections;

  /// No description provided for @petProfile.
  ///
  /// In en, this message translates to:
  /// **'Pet Profile'**
  String get petProfile;

  /// No description provided for @basicInfoVet.
  ///
  /// In en, this message translates to:
  /// **'Basic info, vet details'**
  String get basicInfoVet;

  /// No description provided for @chartAndDataTable.
  ///
  /// In en, this message translates to:
  /// **'Chart and data table'**
  String get chartAndDataTable;

  /// No description provided for @medicationsPreventivesVetVisits.
  ///
  /// In en, this message translates to:
  /// **'Medications, preventives, vet visits'**
  String get medicationsPreventivesVetVisits;

  /// No description provided for @includeFullLog.
  ///
  /// In en, this message translates to:
  /// **'Include full log for each event'**
  String get includeFullLog;

  /// No description provided for @ongoingConditions.
  ///
  /// In en, this message translates to:
  /// **'Ongoing conditions and linked events'**
  String get ongoingConditions;

  /// No description provided for @sharingSection.
  ///
  /// In en, this message translates to:
  /// **'Sharing'**
  String get sharingSection;

  /// No description provided for @accessListAndRoles.
  ///
  /// In en, this message translates to:
  /// **'Access list and roles'**
  String get accessListAndRoles;

  /// No description provided for @downloadReport.
  ///
  /// In en, this message translates to:
  /// **'Download Report'**
  String get downloadReport;

  /// No description provided for @downloadPetReport.
  ///
  /// In en, this message translates to:
  /// **'Download Pet Report'**
  String get downloadPetReport;

  /// No description provided for @generating.
  ///
  /// In en, this message translates to:
  /// **'Generating...'**
  String get generating;

  /// No description provided for @reportGenerated.
  ///
  /// In en, this message translates to:
  /// **'Report downloaded'**
  String get reportGenerated;

  /// No description provided for @reportFailed.
  ///
  /// In en, this message translates to:
  /// **'Report failed: {error}'**
  String reportFailed(String error);

  /// No description provided for @passedAwayConfirmTitle.
  ///
  /// In en, this message translates to:
  /// **'Mark as Passed Away'**
  String get passedAwayConfirmTitle;

  /// No description provided for @passedAwayConfirmMessage.
  ///
  /// In en, this message translates to:
  /// **'Are you sure you want to mark {name} as having crossed the rainbow bridge?'**
  String passedAwayConfirmMessage(String name);

  /// No description provided for @passedAwayCondolence.
  ///
  /// In en, this message translates to:
  /// **'We are so sorry for your loss. {name}\'s profile will be kept as a loving memorial.'**
  String passedAwayCondolence(String name);

  /// No description provided for @confirm.
  ///
  /// In en, this message translates to:
  /// **'Confirm'**
  String get confirm;

  /// No description provided for @ok.
  ///
  /// In en, this message translates to:
  /// **'OK'**
  String get ok;

  /// No description provided for @reminderSnooze.
  ///
  /// In en, this message translates to:
  /// **'Reminder snoozed. We\'ll remind you again later.'**
  String get reminderSnooze;

  /// No description provided for @dontWantToNeuter.
  ///
  /// In en, this message translates to:
  /// **'I don\'t want to neuter'**
  String get dontWantToNeuter;

  /// No description provided for @dontWantToChip.
  ///
  /// In en, this message translates to:
  /// **'I don\'t want to chip / identify my pet'**
  String get dontWantToChip;

  /// No description provided for @chipReminderDog.
  ///
  /// In en, this message translates to:
  /// **'Microchipping is recommended for dogs. It\'s a simple procedure that helps reunite you if your pet gets lost.'**
  String get chipReminderDog;

  /// No description provided for @chipReminderCat.
  ///
  /// In en, this message translates to:
  /// **'Microchipping is recommended for cats. It helps identify your cat and reunite you if they wander off.'**
  String get chipReminderCat;

  /// No description provided for @chipReminderFerret.
  ///
  /// In en, this message translates to:
  /// **'Microchipping is recommended for ferrets. It helps identify your pet if they escape.'**
  String get chipReminderFerret;

  /// No description provided for @chipReminderRabbit.
  ///
  /// In en, this message translates to:
  /// **'Microchipping is recommended for rabbits. It provides a permanent form of identification.'**
  String get chipReminderRabbit;

  /// No description provided for @chipReminderHorse.
  ///
  /// In en, this message translates to:
  /// **'A passport is recommended for horses and ponies. It\'s a legal requirement in many countries.'**
  String get chipReminderHorse;

  /// No description provided for @chipReminderBird.
  ///
  /// In en, this message translates to:
  /// **'A leg ring is recommended for birds. It helps identify your bird if they fly away.'**
  String get chipReminderBird;

  /// No description provided for @chipReminderFish.
  ///
  /// In en, this message translates to:
  /// **'A tank label is recommended for fish tanks. It helps track species and care requirements.'**
  String get chipReminderFish;

  /// No description provided for @chipReminderHamster.
  ///
  /// In en, this message translates to:
  /// **'A photo ID record is recommended for hamsters. Keep a photo for identification purposes.'**
  String get chipReminderHamster;

  /// No description provided for @chipReminderDefault.
  ///
  /// In en, this message translates to:
  /// **'An identification method is recommended for your pet.'**
  String get chipReminderDefault;

  /// No description provided for @neuterReminderTitle.
  ///
  /// In en, this message translates to:
  /// **'Neutering Reminder'**
  String get neuterReminderTitle;

  /// No description provided for @chipReminderTitle.
  ///
  /// In en, this message translates to:
  /// **'Identification Reminder'**
  String get chipReminderTitle;

  /// No description provided for @pdfEventsChecklist.
  ///
  /// In en, this message translates to:
  /// **'Events Checklist'**
  String get pdfEventsChecklist;

  /// No description provided for @pdfAllEvents.
  ///
  /// In en, this message translates to:
  /// **'All Events'**
  String get pdfAllEvents;

  /// No description provided for @pdfGroupedBy.
  ///
  /// In en, this message translates to:
  /// **'{filter}  •  Grouped {group}'**
  String pdfGroupedBy(String filter, String group);

  /// No description provided for @pdfNoEventsToDisplay.
  ///
  /// In en, this message translates to:
  /// **'No events to display.'**
  String get pdfNoEventsToDisplay;

  /// No description provided for @pdfGeneratedBy.
  ///
  /// In en, this message translates to:
  /// **'Generated {date} by AgathaTrack'**
  String pdfGeneratedBy(String date);

  /// No description provided for @pdfPageOf.
  ///
  /// In en, this message translates to:
  /// **'Page {current} of {total}'**
  String pdfPageOf(int current, int total);

  /// No description provided for @pdfPetLabel.
  ///
  /// In en, this message translates to:
  /// **'Pet'**
  String get pdfPetLabel;

  /// No description provided for @pdfDueLabel.
  ///
  /// In en, this message translates to:
  /// **'Due'**
  String get pdfDueLabel;

  /// No description provided for @pdfFreqLabel.
  ///
  /// In en, this message translates to:
  /// **'Freq'**
  String get pdfFreqLabel;

  /// No description provided for @pdfNotesLabel.
  ///
  /// In en, this message translates to:
  /// **'Notes'**
  String get pdfNotesLabel;

  /// No description provided for @pdfIssueLabel.
  ///
  /// In en, this message translates to:
  /// **'Issue'**
  String get pdfIssueLabel;

  /// No description provided for @pdfOnce.
  ///
  /// In en, this message translates to:
  /// **'Once'**
  String get pdfOnce;

  /// No description provided for @pdfDone.
  ///
  /// In en, this message translates to:
  /// **'Done'**
  String get pdfDone;

  /// No description provided for @pdfReportTitle.
  ///
  /// In en, this message translates to:
  /// **'Pet Health Report'**
  String get pdfReportTitle;

  /// No description provided for @pdfAgathaTrack.
  ///
  /// In en, this message translates to:
  /// **'AGATHATRACK'**
  String get pdfAgathaTrack;

  /// No description provided for @pdfPetProfileSection.
  ///
  /// In en, this message translates to:
  /// **'Pet Profile'**
  String get pdfPetProfileSection;

  /// No description provided for @pdfWeightTrackingSection.
  ///
  /// In en, this message translates to:
  /// **'Weight Tracking'**
  String get pdfWeightTrackingSection;

  /// No description provided for @pdfHealthEventsSection.
  ///
  /// In en, this message translates to:
  /// **'Health Events'**
  String get pdfHealthEventsSection;

  /// No description provided for @pdfHealthIssuesSection.
  ///
  /// In en, this message translates to:
  /// **'Health Issues'**
  String get pdfHealthIssuesSection;

  /// No description provided for @pdfSharingSection.
  ///
  /// In en, this message translates to:
  /// **'Sharing'**
  String get pdfSharingSection;

  /// No description provided for @pdfFosterHistorySection.
  ///
  /// In en, this message translates to:
  /// **'Foster History'**
  String get pdfFosterHistorySection;

  /// No description provided for @pdfNoFosterHistory.
  ///
  /// In en, this message translates to:
  /// **'No foster placements recorded yet.'**
  String get pdfNoFosterHistory;

  /// No description provided for @pdfFosterParent.
  ///
  /// In en, this message translates to:
  /// **'Foster parent'**
  String get pdfFosterParent;

  /// No description provided for @pdfPlacementStatus.
  ///
  /// In en, this message translates to:
  /// **'Status'**
  String get pdfPlacementStatus;

  /// No description provided for @pdfPlacementAdopted.
  ///
  /// In en, this message translates to:
  /// **'Adopted'**
  String get pdfPlacementAdopted;

  /// No description provided for @fosterHistory.
  ///
  /// In en, this message translates to:
  /// **'Foster history'**
  String get fosterHistory;

  /// No description provided for @pdfNoWeightData.
  ///
  /// In en, this message translates to:
  /// **'No weight data recorded yet.'**
  String get pdfNoWeightData;

  /// No description provided for @pdfNoHealthEvents.
  ///
  /// In en, this message translates to:
  /// **'No health events recorded yet.'**
  String get pdfNoHealthEvents;

  /// No description provided for @pdfNoHealthIssues.
  ///
  /// In en, this message translates to:
  /// **'No health issues recorded yet.'**
  String get pdfNoHealthIssues;

  /// No description provided for @pdfCurrentRecurring.
  ///
  /// In en, this message translates to:
  /// **'Current & Recurring Events'**
  String get pdfCurrentRecurring;

  /// No description provided for @pdfEventsFromTo.
  ///
  /// In en, this message translates to:
  /// **'Events from {from} to {to}'**
  String pdfEventsFromTo(String from, String to);

  /// No description provided for @pdfNoEventsInPeriod.
  ///
  /// In en, this message translates to:
  /// **'No events in this period.'**
  String get pdfNoEventsInPeriod;

  /// No description provided for @pdfAdminLog.
  ///
  /// In en, this message translates to:
  /// **'Administration Log'**
  String get pdfAdminLog;

  /// No description provided for @pdfName.
  ///
  /// In en, this message translates to:
  /// **'Name'**
  String get pdfName;

  /// No description provided for @pdfSpecies.
  ///
  /// In en, this message translates to:
  /// **'Species'**
  String get pdfSpecies;

  /// No description provided for @pdfBreed.
  ///
  /// In en, this message translates to:
  /// **'Breed'**
  String get pdfBreed;

  /// No description provided for @pdfGender.
  ///
  /// In en, this message translates to:
  /// **'Gender'**
  String get pdfGender;

  /// No description provided for @pdfAge.
  ///
  /// In en, this message translates to:
  /// **'Age'**
  String get pdfAge;

  /// No description provided for @pdfDateOfBirth.
  ///
  /// In en, this message translates to:
  /// **'Date of Birth'**
  String get pdfDateOfBirth;

  /// No description provided for @pdfCurrentWeight.
  ///
  /// In en, this message translates to:
  /// **'Current Weight'**
  String get pdfCurrentWeight;

  /// No description provided for @pdfBio.
  ///
  /// In en, this message translates to:
  /// **'Bio'**
  String get pdfBio;

  /// No description provided for @pdfNeuteredSpayed.
  ///
  /// In en, this message translates to:
  /// **'Neutered / Spayed'**
  String get pdfNeuteredSpayed;

  /// No description provided for @pdfIdMicrochip.
  ///
  /// In en, this message translates to:
  /// **'ID / Microchip'**
  String get pdfIdMicrochip;

  /// No description provided for @pdfInsurance.
  ///
  /// In en, this message translates to:
  /// **'Insurance Details'**
  String get pdfInsurance;

  /// No description provided for @pdfVet.
  ///
  /// In en, this message translates to:
  /// **'Vet'**
  String get pdfVet;

  /// No description provided for @pdfDate.
  ///
  /// In en, this message translates to:
  /// **'Date'**
  String get pdfDate;

  /// No description provided for @pdfWeight.
  ///
  /// In en, this message translates to:
  /// **'Weight'**
  String get pdfWeight;

  /// No description provided for @pdfNotes.
  ///
  /// In en, this message translates to:
  /// **'Notes'**
  String get pdfNotes;

  /// No description provided for @pdfType.
  ///
  /// In en, this message translates to:
  /// **'Type'**
  String get pdfType;

  /// No description provided for @pdfFrequency.
  ///
  /// In en, this message translates to:
  /// **'Frequency'**
  String get pdfFrequency;

  /// No description provided for @pdfNextDue.
  ///
  /// In en, this message translates to:
  /// **'Next Due'**
  String get pdfNextDue;

  /// No description provided for @pdfDosage.
  ///
  /// In en, this message translates to:
  /// **'Dosage'**
  String get pdfDosage;

  /// No description provided for @pdfStart.
  ///
  /// In en, this message translates to:
  /// **'Start'**
  String get pdfStart;

  /// No description provided for @pdfDue.
  ///
  /// In en, this message translates to:
  /// **'Due'**
  String get pdfDue;

  /// No description provided for @pdfCompleted.
  ///
  /// In en, this message translates to:
  /// **'Completed'**
  String get pdfCompleted;

  /// No description provided for @pdfNotShared.
  ///
  /// In en, this message translates to:
  /// **'This pet is not shared with anyone.'**
  String get pdfNotShared;

  /// No description provided for @pdfRole.
  ///
  /// In en, this message translates to:
  /// **'Role'**
  String get pdfRole;

  /// No description provided for @pdfSince.
  ///
  /// In en, this message translates to:
  /// **'Since'**
  String get pdfSince;

  /// No description provided for @pdfGuardian.
  ///
  /// In en, this message translates to:
  /// **'Guardian'**
  String get pdfGuardian;

  /// No description provided for @pdfShared.
  ///
  /// In en, this message translates to:
  /// **'Shared'**
  String get pdfShared;

  /// No description provided for @pdfCarer.
  ///
  /// In en, this message translates to:
  /// **'Carer'**
  String get pdfCarer;

  /// No description provided for @pdfCoParent.
  ///
  /// In en, this message translates to:
  /// **'Co-parent'**
  String get pdfCoParent;

  /// No description provided for @pdfUserNumber.
  ///
  /// In en, this message translates to:
  /// **'User #{id}'**
  String pdfUserNumber(String id);

  /// No description provided for @pdfNEvent.
  ///
  /// In en, this message translates to:
  /// **'{count} event'**
  String pdfNEvent(int count);

  /// No description provided for @pdfNEvents.
  ///
  /// In en, this message translates to:
  /// **'{count} events'**
  String pdfNEvents(int count);

  /// No description provided for @pdfFrom.
  ///
  /// In en, this message translates to:
  /// **'From {date}'**
  String pdfFrom(String date);

  /// No description provided for @pdfUntil.
  ///
  /// In en, this message translates to:
  /// **'Until {date}'**
  String pdfUntil(String date);

  /// No description provided for @pdfLinkedEvents.
  ///
  /// In en, this message translates to:
  /// **'Linked Events'**
  String get pdfLinkedEvents;

  /// No description provided for @pdfCustom.
  ///
  /// In en, this message translates to:
  /// **'Custom'**
  String get pdfCustom;

  /// No description provided for @pdfEvery.
  ///
  /// In en, this message translates to:
  /// **'Every {period}'**
  String pdfEvery(String period);

  /// No description provided for @pdfEveryN.
  ///
  /// In en, this message translates to:
  /// **'Every {n} {periods}'**
  String pdfEveryN(int n, String periods);

  /// No description provided for @pdfFamilyEventsSection.
  ///
  /// In en, this message translates to:
  /// **'Family Events'**
  String get pdfFamilyEventsSection;

  /// No description provided for @pdfNoFamilyEvents.
  ///
  /// In en, this message translates to:
  /// **'No family events recorded for this pet.'**
  String get pdfNoFamilyEvents;

  /// No description provided for @pdfAssignedTo.
  ///
  /// In en, this message translates to:
  /// **'Assigned To'**
  String get pdfAssignedTo;

  /// No description provided for @pdfFromDate.
  ///
  /// In en, this message translates to:
  /// **'From'**
  String get pdfFromDate;

  /// No description provided for @pdfToDate.
  ///
  /// In en, this message translates to:
  /// **'To'**
  String get pdfToDate;

  /// No description provided for @pdfOngoing.
  ///
  /// In en, this message translates to:
  /// **'Ongoing'**
  String get pdfOngoing;

  /// No description provided for @pdfNotificationsSection.
  ///
  /// In en, this message translates to:
  /// **'Notifications'**
  String get pdfNotificationsSection;

  /// No description provided for @pdfNoNotifications.
  ///
  /// In en, this message translates to:
  /// **'No recent notifications for this pet.'**
  String get pdfNoNotifications;

  /// No description provided for @pdfNotificationType.
  ///
  /// In en, this message translates to:
  /// **'Type'**
  String get pdfNotificationType;

  /// No description provided for @pdfNotificationMessage.
  ///
  /// In en, this message translates to:
  /// **'Message'**
  String get pdfNotificationMessage;

  /// No description provided for @familyEventsSection.
  ///
  /// In en, this message translates to:
  /// **'Family Events'**
  String get familyEventsSection;

  /// No description provided for @familyEventsDesc.
  ///
  /// In en, this message translates to:
  /// **'Care assignments and foster stays'**
  String get familyEventsDesc;

  /// No description provided for @notificationsSection.
  ///
  /// In en, this message translates to:
  /// **'Notifications'**
  String get notificationsSection;

  /// No description provided for @notificationsDesc.
  ///
  /// In en, this message translates to:
  /// **'Recent alerts and reminders'**
  String get notificationsDesc;

  /// No description provided for @myOrganizations.
  ///
  /// In en, this message translates to:
  /// **'My Organisations'**
  String get myOrganizations;

  /// No description provided for @shelterTasksEyebrowLabel.
  ///
  /// In en, this message translates to:
  /// **'Shelter tasks'**
  String get shelterTasksEyebrowLabel;

  /// No description provided for @organisationsDashboardTitle.
  ///
  /// In en, this message translates to:
  /// **'Shelters dashboard'**
  String get organisationsDashboardTitle;

  /// No description provided for @discoverOrganizations.
  ///
  /// In en, this message translates to:
  /// **'Discover Organisations'**
  String get discoverOrganizations;

  /// No description provided for @orgDiscoveryEmpty.
  ///
  /// In en, this message translates to:
  /// **'No organisations to discover yet'**
  String get orgDiscoveryEmpty;

  /// No description provided for @orgDiscoveryLoadError.
  ///
  /// In en, this message translates to:
  /// **'Could not load discoverable organisations'**
  String get orgDiscoveryLoadError;

  /// No description provided for @orgDiscoverySearchPlaceholder.
  ///
  /// In en, this message translates to:
  /// **'Search by name'**
  String get orgDiscoverySearchPlaceholder;

  /// No description provided for @orgDiscoverySearchEmpty.
  ///
  /// In en, this message translates to:
  /// **'No organisations match your search'**
  String get orgDiscoverySearchEmpty;

  /// No description provided for @orgDiscoverBrowsingAs.
  ///
  /// In en, this message translates to:
  /// **'You are browsing as {name}'**
  String orgDiscoverBrowsingAs(String name);

  /// No description provided for @orgDiscoverBrowsingAsFallback.
  ///
  /// In en, this message translates to:
  /// **'your account'**
  String get orgDiscoverBrowsingAsFallback;

  /// No description provided for @orgDiscoveryLocation.
  ///
  /// In en, this message translates to:
  /// **'{town}, {administrativeArea}'**
  String orgDiscoveryLocation(String town, String administrativeArea);

  /// No description provided for @organizations.
  ///
  /// In en, this message translates to:
  /// **'Organisations'**
  String get organizations;

  /// No description provided for @createOrganization.
  ///
  /// In en, this message translates to:
  /// **'Create Organisation'**
  String get createOrganization;

  /// No description provided for @orgFormCreate.
  ///
  /// In en, this message translates to:
  /// **'Create'**
  String get orgFormCreate;

  /// No description provided for @editOrganization.
  ///
  /// In en, this message translates to:
  /// **'Edit Organisation'**
  String get editOrganization;

  /// No description provided for @deleteOrganization.
  ///
  /// In en, this message translates to:
  /// **'Delete Organisation'**
  String get deleteOrganization;

  /// No description provided for @organizationName.
  ///
  /// In en, this message translates to:
  /// **'Organisation Name'**
  String get organizationName;

  /// No description provided for @organizationType.
  ///
  /// In en, this message translates to:
  /// **'Type'**
  String get organizationType;

  /// No description provided for @orgTypeProfessional.
  ///
  /// In en, this message translates to:
  /// **'Professional'**
  String get orgTypeProfessional;

  /// No description provided for @orgTypeCharity.
  ///
  /// In en, this message translates to:
  /// **'Charity'**
  String get orgTypeCharity;

  /// No description provided for @orgEmail.
  ///
  /// In en, this message translates to:
  /// **'Email'**
  String get orgEmail;

  /// No description provided for @orgPhone.
  ///
  /// In en, this message translates to:
  /// **'Phone'**
  String get orgPhone;

  /// No description provided for @orgAddress.
  ///
  /// In en, this message translates to:
  /// **'Address'**
  String get orgAddress;

  /// No description provided for @orgTown.
  ///
  /// In en, this message translates to:
  /// **'Town or city'**
  String get orgTown;

  /// No description provided for @orgAdministrativeArea.
  ///
  /// In en, this message translates to:
  /// **'Region or state'**
  String get orgAdministrativeArea;

  /// No description provided for @orgPostcode.
  ///
  /// In en, this message translates to:
  /// **'Postcode'**
  String get orgPostcode;

  /// No description provided for @orgImageHeroGuidance.
  ///
  /// In en, this message translates to:
  /// **'Landscape image (~8:3), at least 1200×450 px. JPG, PNG, or WebP up to 2 MB.'**
  String get orgImageHeroGuidance;

  /// No description provided for @orgImageLogoGuidance.
  ///
  /// In en, this message translates to:
  /// **'Square logo, at least 256×256 px. Shown as a circle. JPG, PNG, or WebP up to 2 MB.'**
  String get orgImageLogoGuidance;

  /// No description provided for @orgProfileSettingsTooltip.
  ///
  /// In en, this message translates to:
  /// **'Edit organisation settings'**
  String get orgProfileSettingsTooltip;

  /// No description provided for @orgProfileEditTooltip.
  ///
  /// In en, this message translates to:
  /// **'Edit organisation'**
  String get orgProfileEditTooltip;

  /// No description provided for @orgWebsite.
  ///
  /// In en, this message translates to:
  /// **'Website'**
  String get orgWebsite;

  /// No description provided for @orgBio.
  ///
  /// In en, this message translates to:
  /// **'Bio'**
  String get orgBio;

  /// No description provided for @orgMembers.
  ///
  /// In en, this message translates to:
  /// **'Members'**
  String get orgMembers;

  /// No description provided for @orgPets.
  ///
  /// In en, this message translates to:
  /// **'Pets'**
  String get orgPets;

  /// No description provided for @orgPetsTabNeedAttention.
  ///
  /// In en, this message translates to:
  /// **'Need attention'**
  String get orgPetsTabNeedAttention;

  /// No description provided for @orgPetsTabInFoster.
  ///
  /// In en, this message translates to:
  /// **'In foster'**
  String get orgPetsTabInFoster;

  /// No description provided for @orgPetsTabAdopted.
  ///
  /// In en, this message translates to:
  /// **'Adopted'**
  String get orgPetsTabAdopted;

  /// No description provided for @orgPetsTabAll.
  ///
  /// In en, this message translates to:
  /// **'All'**
  String get orgPetsTabAll;

  /// No description provided for @orgPetsFiltersLabel.
  ///
  /// In en, this message translates to:
  /// **'Filters'**
  String get orgPetsFiltersLabel;

  /// No description provided for @collectionFilterMore.
  ///
  /// In en, this message translates to:
  /// **'More filters'**
  String get collectionFilterMore;

  /// No description provided for @collectionFilterClearAll.
  ///
  /// In en, this message translates to:
  /// **'Clear all filters'**
  String get collectionFilterClearAll;

  /// No description provided for @collectionFiltersWithCount.
  ///
  /// In en, this message translates to:
  /// **'Filters {count}'**
  String collectionFiltersWithCount(int count);

  /// No description provided for @collectionFilterSkippedHidden.
  ///
  /// In en, this message translates to:
  /// **'Skipped hidden'**
  String get collectionFilterSkippedHidden;

  /// No description provided for @eventFilterFamilyLabel.
  ///
  /// In en, this message translates to:
  /// **'Category'**
  String get eventFilterFamilyLabel;

  /// No description provided for @eventFilterGroupLabel.
  ///
  /// In en, this message translates to:
  /// **'Group'**
  String get eventFilterGroupLabel;

  /// No description provided for @eventFilterStatusLabel.
  ///
  /// In en, this message translates to:
  /// **'Status'**
  String get eventFilterStatusLabel;

  /// No description provided for @eventFilterRecurrenceLabel.
  ///
  /// In en, this message translates to:
  /// **'Recurrence'**
  String get eventFilterRecurrenceLabel;

  /// No description provided for @eventFilterSkippedLabel.
  ///
  /// In en, this message translates to:
  /// **'Skipped'**
  String get eventFilterSkippedLabel;

  /// No description provided for @eventFilterCohortLabel.
  ///
  /// In en, this message translates to:
  /// **'Ownership'**
  String get eventFilterCohortLabel;

  /// No description provided for @orgPetsFilterName.
  ///
  /// In en, this message translates to:
  /// **'Name'**
  String get orgPetsFilterName;

  /// No description provided for @orgPetsFilterFosteredBy.
  ///
  /// In en, this message translates to:
  /// **'Fostered by'**
  String get orgPetsFilterFosteredBy;

  /// No description provided for @orgPetsFilterShadow.
  ///
  /// In en, this message translates to:
  /// **'Shadow'**
  String get orgPetsFilterShadow;

  /// No description provided for @orgPetsFilterRainbowBridge.
  ///
  /// In en, this message translates to:
  /// **'Rainbow bridge'**
  String get orgPetsFilterRainbowBridge;

  /// No description provided for @orgPetsFilterNameHint.
  ///
  /// In en, this message translates to:
  /// **'Search by pet name'**
  String get orgPetsFilterNameHint;

  /// No description provided for @orgPetsFilterFosteredByHint.
  ///
  /// In en, this message translates to:
  /// **'Search by foster parent'**
  String get orgPetsFilterFosteredByHint;

  /// No description provided for @orgPetsNeedAttentionNotInFoster.
  ///
  /// In en, this message translates to:
  /// **'Not in foster'**
  String get orgPetsNeedAttentionNotInFoster;

  /// No description provided for @orgPetsNeedAttentionFosterFinishingSoon.
  ///
  /// In en, this message translates to:
  /// **'Foster finishing soon'**
  String get orgPetsNeedAttentionFosterFinishingSoon;

  /// No description provided for @orgPetsNeedAttentionTooltip.
  ///
  /// In en, this message translates to:
  /// **'Pets that are not in foster, or whose foster placement ends within 10 days with no next session or adoption planned.'**
  String get orgPetsNeedAttentionTooltip;

  /// No description provided for @orgPetsEmptyTab.
  ///
  /// In en, this message translates to:
  /// **'No pets match this view'**
  String get orgPetsEmptyTab;

  /// No description provided for @orgArchived.
  ///
  /// In en, this message translates to:
  /// **'Archived Pets'**
  String get orgArchived;

  /// No description provided for @orgNoOrganizations.
  ///
  /// In en, this message translates to:
  /// **'No organisations yet'**
  String get orgNoOrganizations;

  /// No description provided for @orgLoadErrorTitle.
  ///
  /// In en, this message translates to:
  /// **'We couldn’t load your shelters'**
  String get orgLoadErrorTitle;

  /// No description provided for @orgLoadError.
  ///
  /// In en, this message translates to:
  /// **'We couldn’t load your shelters. Please try again.'**
  String get orgLoadError;

  /// No description provided for @orgCreateFirst.
  ///
  /// In en, this message translates to:
  /// **'Create your first organisation to get started'**
  String get orgCreateFirst;

  /// No description provided for @createOrJoinOrganization.
  ///
  /// In en, this message translates to:
  /// **'Create an organisation'**
  String get createOrJoinOrganization;

  /// No description provided for @orgMembershipByEmailInvite.
  ///
  /// In en, this message translates to:
  /// **'To join an organisation, ask an admin to invite you by email.'**
  String get orgMembershipByEmailInvite;

  /// No description provided for @orgInviteEmailRequired.
  ///
  /// In en, this message translates to:
  /// **'Email is required'**
  String get orgInviteEmailRequired;

  /// No description provided for @orgInviteEmailInvalid.
  ///
  /// In en, this message translates to:
  /// **'Enter a valid email address'**
  String get orgInviteEmailInvalid;

  /// No description provided for @joinOrganization.
  ///
  /// In en, this message translates to:
  /// **'Join Organisation'**
  String get joinOrganization;

  /// No description provided for @enterInviteCode.
  ///
  /// In en, this message translates to:
  /// **'Enter the invite code you received'**
  String get enterInviteCode;

  /// No description provided for @inviteCode.
  ///
  /// In en, this message translates to:
  /// **'Invite code'**
  String get inviteCode;

  /// No description provided for @joinSuccess.
  ///
  /// In en, this message translates to:
  /// **'Successfully joined the organisation'**
  String get joinSuccess;

  /// No description provided for @join.
  ///
  /// In en, this message translates to:
  /// **'Join'**
  String get join;

  /// No description provided for @orgSuperUser.
  ///
  /// In en, this message translates to:
  /// **'Super admin'**
  String get orgSuperUser;

  /// No description provided for @orgSuperAdmin.
  ///
  /// In en, this message translates to:
  /// **'Super admin'**
  String get orgSuperAdmin;

  /// No description provided for @orgMember.
  ///
  /// In en, this message translates to:
  /// **'Admin'**
  String get orgMember;

  /// No description provided for @orgAdmin.
  ///
  /// In en, this message translates to:
  /// **'Admin'**
  String get orgAdmin;

  /// No description provided for @orgFoster.
  ///
  /// In en, this message translates to:
  /// **'Foster'**
  String get orgFoster;

  /// No description provided for @orgAssociate.
  ///
  /// In en, this message translates to:
  /// **'Associate'**
  String get orgAssociate;

  /// No description provided for @orgFosterBadgeUnderReview.
  ///
  /// In en, this message translates to:
  /// **'Foster · Under review'**
  String get orgFosterBadgeUnderReview;

  /// No description provided for @orgFosterBadgeApproved.
  ///
  /// In en, this message translates to:
  /// **'Foster'**
  String get orgFosterBadgeApproved;

  /// No description provided for @orgFosterBadgeNeedsAttention.
  ///
  /// In en, this message translates to:
  /// **'Foster · Needs attention'**
  String get orgFosterBadgeNeedsAttention;

  /// No description provided for @orgFosterBadgeExternal.
  ///
  /// In en, this message translates to:
  /// **'Foster · External'**
  String get orgFosterBadgeExternal;

  /// No description provided for @fosterOnboardingStatusTitle.
  ///
  /// In en, this message translates to:
  /// **'Foster onboarding status'**
  String get fosterOnboardingStatusTitle;

  /// No description provided for @fosterOnboardingNotRecordedYet.
  ///
  /// In en, this message translates to:
  /// **'Not recorded yet'**
  String get fosterOnboardingNotRecordedYet;

  /// No description provided for @fosterOnboardingConfirmStep.
  ///
  /// In en, this message translates to:
  /// **'Confirm'**
  String get fosterOnboardingConfirmStep;

  /// No description provided for @fosterOnboardingStepConnected.
  ///
  /// In en, this message translates to:
  /// **'Connected to organisation'**
  String get fosterOnboardingStepConnected;

  /// No description provided for @fosterOnboardingStepProfile.
  ///
  /// In en, this message translates to:
  /// **'Profile on AgathaTrack'**
  String get fosterOnboardingStepProfile;

  /// No description provided for @fosterOnboardingStepInvitationAccepted.
  ///
  /// In en, this message translates to:
  /// **'Invitation accepted'**
  String get fosterOnboardingStepInvitationAccepted;

  /// No description provided for @fosterOnboardingStepUnderReview.
  ///
  /// In en, this message translates to:
  /// **'Under review'**
  String get fosterOnboardingStepUnderReview;

  /// No description provided for @fosterOnboardingStepOnboardingForm.
  ///
  /// In en, this message translates to:
  /// **'Onboarding form completed'**
  String get fosterOnboardingStepOnboardingForm;

  /// No description provided for @fosterOnboardingStepHomeVisit.
  ///
  /// In en, this message translates to:
  /// **'Home visit recorded'**
  String get fosterOnboardingStepHomeVisit;

  /// No description provided for @fosterOnboardingStepCompetencies.
  ///
  /// In en, this message translates to:
  /// **'Competencies confirmed'**
  String get fosterOnboardingStepCompetencies;

  /// No description provided for @fosterOnboardingStepAgreement.
  ///
  /// In en, this message translates to:
  /// **'Agreement signed'**
  String get fosterOnboardingStepAgreement;

  /// No description provided for @fosterOnboardingStepApproved.
  ///
  /// In en, this message translates to:
  /// **'Approved foster'**
  String get fosterOnboardingStepApproved;

  /// No description provided for @orgSelectNewRole.
  ///
  /// In en, this message translates to:
  /// **'Select new role'**
  String get orgSelectNewRole;

  /// No description provided for @orgInviteMember.
  ///
  /// In en, this message translates to:
  /// **'Invite Member'**
  String get orgInviteMember;

  /// No description provided for @orgInviteLinkCopied.
  ///
  /// In en, this message translates to:
  /// **'Invite link copied to clipboard'**
  String get orgInviteLinkCopied;

  /// No description provided for @orgInviteExpiry.
  ///
  /// In en, this message translates to:
  /// **'This invite link expires in 7 days'**
  String get orgInviteExpiry;

  /// No description provided for @orgJoinSuccess.
  ///
  /// In en, this message translates to:
  /// **'Successfully joined organisation'**
  String get orgJoinSuccess;

  /// No description provided for @orgLeave.
  ///
  /// In en, this message translates to:
  /// **'Leave Organisation'**
  String get orgLeave;

  /// No description provided for @orgLeaveConfirm.
  ///
  /// In en, this message translates to:
  /// **'Are you sure you want to leave this organisation?'**
  String get orgLeaveConfirm;

  /// No description provided for @orgRemoveMember.
  ///
  /// In en, this message translates to:
  /// **'Remove Member'**
  String get orgRemoveMember;

  /// No description provided for @orgRemoveMemberConfirm.
  ///
  /// In en, this message translates to:
  /// **'Are you sure you want to remove this member?'**
  String get orgRemoveMemberConfirm;

  /// No description provided for @orgChangeRole.
  ///
  /// In en, this message translates to:
  /// **'Change Role'**
  String get orgChangeRole;

  /// No description provided for @orgPromoteToSuperUser.
  ///
  /// In en, this message translates to:
  /// **'Promote to Super User'**
  String get orgPromoteToSuperUser;

  /// No description provided for @orgDemoteToMember.
  ///
  /// In en, this message translates to:
  /// **'Demote to Member'**
  String get orgDemoteToMember;

  /// No description provided for @orgDeleteConfirm.
  ///
  /// In en, this message translates to:
  /// **'Are you sure you want to delete this organisation? This action cannot be undone.'**
  String get orgDeleteConfirm;

  /// No description provided for @orgDeleteRequireNoPets.
  ///
  /// In en, this message translates to:
  /// **'Transfer or remove all pets before deleting'**
  String get orgDeleteRequireNoPets;

  /// No description provided for @orgNoPets.
  ///
  /// In en, this message translates to:
  /// **'No pets in this organisation'**
  String get orgNoPets;

  /// No description provided for @orgNoMembers.
  ///
  /// In en, this message translates to:
  /// **'No members'**
  String get orgNoMembers;

  /// No description provided for @orgNoArchived.
  ///
  /// In en, this message translates to:
  /// **'No archived records'**
  String get orgNoArchived;

  /// No description provided for @orgAddPet.
  ///
  /// In en, this message translates to:
  /// **'Add Pet'**
  String get orgAddPet;

  /// No description provided for @transferPet.
  ///
  /// In en, this message translates to:
  /// **'Transfer Pet'**
  String get transferPet;

  /// No description provided for @transferToUser.
  ///
  /// In en, this message translates to:
  /// **'Transfer to User'**
  String get transferToUser;

  /// No description provided for @transferToOrganization.
  ///
  /// In en, this message translates to:
  /// **'Transfer to Organisation'**
  String get transferToOrganization;

  /// No description provided for @transferType.
  ///
  /// In en, this message translates to:
  /// **'Transfer Type'**
  String get transferType;

  /// No description provided for @transferTypeAdoption.
  ///
  /// In en, this message translates to:
  /// **'Adoption'**
  String get transferTypeAdoption;

  /// No description provided for @transferTypeTransfer.
  ///
  /// In en, this message translates to:
  /// **'Transfer'**
  String get transferTypeTransfer;

  /// No description provided for @transferTypeRelease.
  ///
  /// In en, this message translates to:
  /// **'Release'**
  String get transferTypeRelease;

  /// No description provided for @transferTypeOther.
  ///
  /// In en, this message translates to:
  /// **'Other'**
  String get transferTypeOther;

  /// No description provided for @recipientEmail.
  ///
  /// In en, this message translates to:
  /// **'Recipient Email'**
  String get recipientEmail;

  /// No description provided for @transferNotes.
  ///
  /// In en, this message translates to:
  /// **'Notes (optional)'**
  String get transferNotes;

  /// No description provided for @confirmTransfer.
  ///
  /// In en, this message translates to:
  /// **'Confirm Transfer'**
  String get confirmTransfer;

  /// No description provided for @transferConfirmTitle.
  ///
  /// In en, this message translates to:
  /// **'Confirm Transfer'**
  String get transferConfirmTitle;

  /// No description provided for @transferConfirmMessage.
  ///
  /// In en, this message translates to:
  /// **'Are you sure you want to transfer {petName}? This action cannot be undone.'**
  String transferConfirmMessage(String petName);

  /// No description provided for @transferSuccess.
  ///
  /// In en, this message translates to:
  /// **'Custody transfer request sent'**
  String get transferSuccess;

  /// No description provided for @transferRequestSent.
  ///
  /// In en, this message translates to:
  /// **'Custody transfer request sent. The recipient must accept to complete the transfer.'**
  String get transferRequestSent;

  /// No description provided for @pendingCustodyTransfers.
  ///
  /// In en, this message translates to:
  /// **'Pending custody transfers'**
  String get pendingCustodyTransfers;

  /// No description provided for @acceptCustodyTransfer.
  ///
  /// In en, this message translates to:
  /// **'Accept transfer'**
  String get acceptCustodyTransfer;

  /// No description provided for @custodyTransferAccepted.
  ///
  /// In en, this message translates to:
  /// **'Custody transfer accepted'**
  String get custodyTransferAccepted;

  /// No description provided for @custodyTransferKindIndividual.
  ///
  /// In en, this message translates to:
  /// **'Adoption to individual'**
  String get custodyTransferKindIndividual;

  /// No description provided for @custodyTransferKindOrgToOrg.
  ///
  /// In en, this message translates to:
  /// **'Transfer to organisation'**
  String get custodyTransferKindOrgToOrg;

  /// No description provided for @custodyTransferKindReturn.
  ///
  /// In en, this message translates to:
  /// **'Return to organisation'**
  String get custodyTransferKindReturn;

  /// No description provided for @orgConnections.
  ///
  /// In en, this message translates to:
  /// **'Connected organisations'**
  String get orgConnections;

  /// No description provided for @orgConnectionsEmpty.
  ///
  /// In en, this message translates to:
  /// **'No connected organisations yet'**
  String get orgConnectionsEmpty;

  /// No description provided for @orgConnectionCount.
  ///
  /// In en, this message translates to:
  /// **'{count, plural, =1{1 connection} other{{count} connections}}'**
  String orgConnectionCount(int count);

  /// No description provided for @createConnectionRequest.
  ///
  /// In en, this message translates to:
  /// **'Connect to organisation'**
  String get createConnectionRequest;

  /// No description provided for @targetOrgId.
  ///
  /// In en, this message translates to:
  /// **'Target organisation ID'**
  String get targetOrgId;

  /// No description provided for @connectionTokenCreated.
  ///
  /// In en, this message translates to:
  /// **'Connection link created. Share this token with the other organisation\'s admin:'**
  String get connectionTokenCreated;

  /// No description provided for @acceptConnection.
  ///
  /// In en, this message translates to:
  /// **'Accept connection'**
  String get acceptConnection;

  /// No description provided for @connectionAccepted.
  ///
  /// In en, this message translates to:
  /// **'Organisations are now connected'**
  String get connectionAccepted;

  /// No description provided for @disconnectOrganisation.
  ///
  /// In en, this message translates to:
  /// **'Disconnect'**
  String get disconnectOrganisation;

  /// No description provided for @disconnectOrganisationConfirm.
  ///
  /// In en, this message translates to:
  /// **'Disconnect from {orgName}? Pending transfers between you will be cancelled.'**
  String disconnectOrganisationConfirm(String orgName);

  /// No description provided for @transferToOrganisation.
  ///
  /// In en, this message translates to:
  /// **'Transfer to organisation'**
  String get transferToOrganisation;

  /// No description provided for @selectConnectedOrg.
  ///
  /// In en, this message translates to:
  /// **'Select connected organisation'**
  String get selectConnectedOrg;

  /// No description provided for @requestReturnToOrg.
  ///
  /// In en, this message translates to:
  /// **'Return to organisation'**
  String get requestReturnToOrg;

  /// No description provided for @returnRequestSent.
  ///
  /// In en, this message translates to:
  /// **'Return request sent'**
  String get returnRequestSent;

  /// No description provided for @homeHiddenPets.
  ///
  /// In en, this message translates to:
  /// **'Hidden from home list'**
  String get homeHiddenPets;

  /// No description provided for @hideFromHomeList.
  ///
  /// In en, this message translates to:
  /// **'Hide from home list'**
  String get hideFromHomeList;

  /// No description provided for @hideFromHomeListConfirm.
  ///
  /// In en, this message translates to:
  /// **'Hide {petName} from your home pet list? The pet stays visible in the organisation section.'**
  String hideFromHomeListConfirm(String petName);

  /// No description provided for @hideFosteredPet.
  ///
  /// In en, this message translates to:
  /// **'Hide fostered pet'**
  String get hideFosteredPet;

  /// No description provided for @hideFosteredPetConfirm.
  ///
  /// In en, this message translates to:
  /// **'Hide {petName} from your list and health dashboard?'**
  String hideFosteredPetConfirm(String petName);

  /// No description provided for @frozenShadow.
  ///
  /// In en, this message translates to:
  /// **'Frozen shadow'**
  String get frozenShadow;

  /// No description provided for @shadowSnapshotReadOnly.
  ///
  /// In en, this message translates to:
  /// **'Point-in-time snapshot — does not sync with the live pet.'**
  String get shadowSnapshotReadOnly;

  /// No description provided for @shadowCapturedAt.
  ///
  /// In en, this message translates to:
  /// **'Captured {date}'**
  String shadowCapturedAt(String date);

  /// No description provided for @shadowHealthEntries.
  ///
  /// In en, this message translates to:
  /// **'Health entries in snapshot'**
  String get shadowHealthEntries;

  /// No description provided for @shadowWeightEntries.
  ///
  /// In en, this message translates to:
  /// **'Weight entries in snapshot'**
  String get shadowWeightEntries;

  /// No description provided for @revokeConnectionRequest.
  ///
  /// In en, this message translates to:
  /// **'Revoke request'**
  String get revokeConnectionRequest;

  /// No description provided for @connectionRequests.
  ///
  /// In en, this message translates to:
  /// **'Connection requests'**
  String get connectionRequests;

  /// No description provided for @noConnectionRequests.
  ///
  /// In en, this message translates to:
  /// **'No connection requests'**
  String get noConnectionRequests;

  /// No description provided for @orgToOrgTransferNotes.
  ///
  /// In en, this message translates to:
  /// **'Transfer notes (optional)'**
  String get orgToOrgTransferNotes;

  /// No description provided for @transferOwnership.
  ///
  /// In en, this message translates to:
  /// **'Transfer ownership'**
  String get transferOwnership;

  /// No description provided for @transferNameConfirmationHint.
  ///
  /// In en, this message translates to:
  /// **'Type the pet\'s name to confirm'**
  String get transferNameConfirmationHint;

  /// No description provided for @transferNameMismatch.
  ///
  /// In en, this message translates to:
  /// **'Pet name does not match'**
  String get transferNameMismatch;

  /// No description provided for @transferOwnershipDescription.
  ///
  /// In en, this message translates to:
  /// **'Transfer full ownership to another user. You will keep shared access unless they remove you.'**
  String get transferOwnershipDescription;

  /// No description provided for @archivedPets.
  ///
  /// In en, this message translates to:
  /// **'Archived Pets'**
  String get archivedPets;

  /// No description provided for @archivedOn.
  ///
  /// In en, this message translates to:
  /// **'Archived on {date}'**
  String archivedOn(String date);

  /// No description provided for @noArchivedPets.
  ///
  /// In en, this message translates to:
  /// **'No archived pets'**
  String get noArchivedPets;

  /// No description provided for @orgNameRequired.
  ///
  /// In en, this message translates to:
  /// **'Organisation name is required'**
  String get orgNameRequired;

  /// No description provided for @orgCreated.
  ///
  /// In en, this message translates to:
  /// **'Organisation created'**
  String get orgCreated;

  /// No description provided for @orgUpdated.
  ///
  /// In en, this message translates to:
  /// **'Organisation updated'**
  String get orgUpdated;

  /// No description provided for @orgDeleted.
  ///
  /// In en, this message translates to:
  /// **'Organisation deleted'**
  String get orgDeleted;

  /// No description provided for @memberCount.
  ///
  /// In en, this message translates to:
  /// **'{count} members'**
  String memberCount(int count);

  /// No description provided for @orgMemberCountSummary.
  ///
  /// In en, this message translates to:
  /// **'{registered} registered members + {external} external'**
  String orgMemberCountSummary(int registered, int external);

  /// No description provided for @orgMemberCountRegisteredOnly.
  ///
  /// In en, this message translates to:
  /// **'{registered} registered members'**
  String orgMemberCountRegisteredOnly(int registered);

  /// No description provided for @orgUploadPicture.
  ///
  /// In en, this message translates to:
  /// **'Upload picture'**
  String get orgUploadPicture;

  /// No description provided for @orgUploadCover.
  ///
  /// In en, this message translates to:
  /// **'Upload cover'**
  String get orgUploadCover;

  /// No description provided for @orgUploadLogo.
  ///
  /// In en, this message translates to:
  /// **'Upload logo'**
  String get orgUploadLogo;

  /// No description provided for @orgPicture.
  ///
  /// In en, this message translates to:
  /// **'Organisation picture'**
  String get orgPicture;

  /// No description provided for @orgLogo.
  ///
  /// In en, this message translates to:
  /// **'Organisation logo'**
  String get orgLogo;

  /// No description provided for @petCount.
  ///
  /// In en, this message translates to:
  /// **'{count} pets'**
  String petCount(int count);

  /// No description provided for @remindBefore.
  ///
  /// In en, this message translates to:
  /// **'Remind me'**
  String get remindBefore;

  /// No description provided for @daysBefore.
  ///
  /// In en, this message translates to:
  /// **'day(s) before'**
  String get daysBefore;

  /// No description provided for @undoComplete.
  ///
  /// In en, this message translates to:
  /// **'Undo\nComplete'**
  String get undoComplete;

  /// No description provided for @undoCompleteDone.
  ///
  /// In en, this message translates to:
  /// **'{name} marked as not completed'**
  String undoCompleteDone(String name);

  /// No description provided for @addUser.
  ///
  /// In en, this message translates to:
  /// **'Add a User'**
  String get addUser;

  /// No description provided for @inviteByEmail.
  ///
  /// In en, this message translates to:
  /// **'Invite by Email'**
  String get inviteByEmail;

  /// No description provided for @sendInvite.
  ///
  /// In en, this message translates to:
  /// **'Send Invite'**
  String get sendInvite;

  /// No description provided for @selectRole.
  ///
  /// In en, this message translates to:
  /// **'Select Role'**
  String get selectRole;

  /// No description provided for @inviteSent.
  ///
  /// In en, this message translates to:
  /// **'Invitation sent successfully'**
  String get inviteSent;

  /// No description provided for @pendingInvites.
  ///
  /// In en, this message translates to:
  /// **'Pending Invitations'**
  String get pendingInvites;

  /// No description provided for @inviteToJoinOrg.
  ///
  /// In en, this message translates to:
  /// **'You\'ve been invited to join {orgName}'**
  String inviteToJoinOrg(String orgName);

  /// No description provided for @inviteAsRole.
  ///
  /// In en, this message translates to:
  /// **'as {role}'**
  String inviteAsRole(String role);

  /// No description provided for @acceptInvite.
  ///
  /// In en, this message translates to:
  /// **'Accept'**
  String get acceptInvite;

  /// No description provided for @declineInvite.
  ///
  /// In en, this message translates to:
  /// **'Decline'**
  String get declineInvite;

  /// No description provided for @userNotFound.
  ///
  /// In en, this message translates to:
  /// **'No user found with this email'**
  String get userNotFound;

  /// No description provided for @inviteAccepted.
  ///
  /// In en, this message translates to:
  /// **'Invitation accepted'**
  String get inviteAccepted;

  /// No description provided for @inviteDeclined.
  ///
  /// In en, this message translates to:
  /// **'Invitation declined'**
  String get inviteDeclined;

  /// No description provided for @alreadyMember.
  ///
  /// In en, this message translates to:
  /// **'This user is already a member'**
  String get alreadyMember;

  /// No description provided for @enterEmail.
  ///
  /// In en, this message translates to:
  /// **'Enter the user\'s email address'**
  String get enterEmail;

  /// No description provided for @invitedBy.
  ///
  /// In en, this message translates to:
  /// **'Invited by {name}'**
  String invitedBy(String name);

  /// No description provided for @people.
  ///
  /// In en, this message translates to:
  /// **'People'**
  String get people;

  /// No description provided for @orgPeopleDescription.
  ///
  /// In en, this message translates to:
  /// **'Everyone in your organisation. The green disk shows how many pets each person is currently fostering.'**
  String get orgPeopleDescription;

  /// No description provided for @orgPeopleEmpty.
  ///
  /// In en, this message translates to:
  /// **'No people yet.'**
  String get orgPeopleEmpty;

  /// No description provided for @orgPeopleSearchPlaceholder.
  ///
  /// In en, this message translates to:
  /// **'Search by name'**
  String get orgPeopleSearchPlaceholder;

  /// No description provided for @orgPeopleSearchEmpty.
  ///
  /// In en, this message translates to:
  /// **'No people match your search'**
  String get orgPeopleSearchEmpty;

  /// No description provided for @orgPeopleSelect.
  ///
  /// In en, this message translates to:
  /// **'Select'**
  String get orgPeopleSelect;

  /// No description provided for @orgPeopleSelectedCount.
  ///
  /// In en, this message translates to:
  /// **'{count} selected'**
  String orgPeopleSelectedCount(int count);

  /// No description provided for @orgPeopleBulkActions.
  ///
  /// In en, this message translates to:
  /// **'Bulk actions'**
  String get orgPeopleBulkActions;

  /// No description provided for @orgPeopleBulkChangeRole.
  ///
  /// In en, this message translates to:
  /// **'Change role'**
  String get orgPeopleBulkChangeRole;

  /// No description provided for @orgPeopleBulkOnboardFoster.
  ///
  /// In en, this message translates to:
  /// **'Onboard as foster'**
  String get orgPeopleBulkOnboardFoster;

  /// No description provided for @orgPeopleBulkOnboardFosterComingSoon.
  ///
  /// In en, this message translates to:
  /// **'Foster onboarding coming in a future update'**
  String get orgPeopleBulkOnboardFosterComingSoon;

  /// No description provided for @orgFosterInviteByEmailTitle.
  ///
  /// In en, this message translates to:
  /// **'Invite to foster by email'**
  String get orgFosterInviteByEmailTitle;

  /// No description provided for @orgFosterInviteByEmailDescription.
  ///
  /// In en, this message translates to:
  /// **'Send an invitation to foster via AgathaTrack. New users receive an email; existing users get an in-app notification.'**
  String get orgFosterInviteByEmailDescription;

  /// No description provided for @orgFosterInviteSentEmail.
  ///
  /// In en, this message translates to:
  /// **'Foster invitation email sent'**
  String get orgFosterInviteSentEmail;

  /// No description provided for @orgFosterInviteSentInApp.
  ///
  /// In en, this message translates to:
  /// **'Foster invitation sent in the app'**
  String get orgFosterInviteSentInApp;

  /// No description provided for @orgFosterOnboardBulkSuccess.
  ///
  /// In en, this message translates to:
  /// **'Selected people invited to foster onboarding'**
  String get orgFosterOnboardBulkSuccess;

  /// No description provided for @orgEmailTemplatesSectionTitle.
  ///
  /// In en, this message translates to:
  /// **'Email templates'**
  String get orgEmailTemplatesSectionTitle;

  /// No description provided for @orgEmailTemplateEditorTitle.
  ///
  /// In en, this message translates to:
  /// **'Edit email template'**
  String orgEmailTemplateEditorTitle(String key);

  /// No description provided for @orgEmailTemplateEditorHint.
  ///
  /// In en, this message translates to:
  /// **'Use placeholders such as org.name, inviter.name, and signup_url.'**
  String get orgEmailTemplateEditorHint;

  /// No description provided for @orgEmailTemplateSaved.
  ///
  /// In en, this message translates to:
  /// **'Email template saved'**
  String get orgEmailTemplateSaved;

  /// No description provided for @orgEmailTemplateSubject.
  ///
  /// In en, this message translates to:
  /// **'Subject line'**
  String get orgEmailTemplateSubject;

  /// No description provided for @orgEmailTemplateBody.
  ///
  /// In en, this message translates to:
  /// **'Email body'**
  String get orgEmailTemplateBody;

  /// No description provided for @addExternalFoster.
  ///
  /// In en, this message translates to:
  /// **'Add foster manually'**
  String get addExternalFoster;

  /// No description provided for @fosterContactAddress.
  ///
  /// In en, this message translates to:
  /// **'Foster contact address'**
  String get fosterContactAddress;

  /// No description provided for @editFosterContact.
  ///
  /// In en, this message translates to:
  /// **'Edit foster contact'**
  String get editFosterContact;

  /// No description provided for @fosterContactSaved.
  ///
  /// In en, this message translates to:
  /// **'Foster contact details saved'**
  String get fosterContactSaved;

  /// No description provided for @currentlyFostering.
  ///
  /// In en, this message translates to:
  /// **'Currently fostering'**
  String get currentlyFostering;

  /// No description provided for @previouslyFostered.
  ///
  /// In en, this message translates to:
  /// **'Previously fostered'**
  String get previouslyFostered;

  /// No description provided for @noPreviousFosterPlacements.
  ///
  /// In en, this message translates to:
  /// **'No previous foster placements'**
  String get noPreviousFosterPlacements;

  /// No description provided for @placementOutcomeAdopted.
  ///
  /// In en, this message translates to:
  /// **'Adopted'**
  String get placementOutcomeAdopted;

  /// No description provided for @placementOutcomeNotInFoster.
  ///
  /// In en, this message translates to:
  /// **'Not in foster'**
  String get placementOutcomeNotInFoster;

  /// No description provided for @placementOutcomeElsewhere.
  ///
  /// In en, this message translates to:
  /// **'In foster elsewhere'**
  String get placementOutcomeElsewhere;

  /// No description provided for @placementOutcomePassedAway.
  ///
  /// In en, this message translates to:
  /// **'Passed away'**
  String get placementOutcomePassedAway;

  /// No description provided for @lawfulBasisConfirm.
  ///
  /// In en, this message translates to:
  /// **'I confirm I have a lawful basis to store this person\'s contact details for shelter foster coordination. They will receive an email explaining retention and how to opt out of outreach.'**
  String get lawfulBasisConfirm;

  /// No description provided for @lawfulBasisConfirmRequired.
  ///
  /// In en, this message translates to:
  /// **'Please confirm you have a lawful basis to add this contact.'**
  String get lawfulBasisConfirmRequired;

  /// No description provided for @emailRequiredForExternalFoster.
  ///
  /// In en, this message translates to:
  /// **'Email is required so we can send a privacy notice'**
  String get emailRequiredForExternalFoster;

  /// No description provided for @externalFosterNoticeSent.
  ///
  /// In en, this message translates to:
  /// **'External foster added and privacy notice sent'**
  String get externalFosterNoticeSent;

  /// No description provided for @orgNotesOperationalOnly.
  ///
  /// In en, this message translates to:
  /// **'Operational notes only — avoid sensitive personal information'**
  String get orgNotesOperationalOnly;

  /// No description provided for @fosterParents.
  ///
  /// In en, this message translates to:
  /// **'Foster parents'**
  String get fosterParents;

  /// No description provided for @fosterParentsDescription.
  ///
  /// In en, this message translates to:
  /// **'Members and contacts who can foster organisation pets. Pet counts reflect active placements.'**
  String get fosterParentsDescription;

  /// No description provided for @manageFostersTitle.
  ///
  /// In en, this message translates to:
  /// **'Manage fosters'**
  String get manageFostersTitle;

  /// No description provided for @manageFostersDescription.
  ///
  /// In en, this message translates to:
  /// **'Operational view of foster families — invite, review, and track who is fostering now.'**
  String get manageFostersDescription;

  /// No description provided for @manageFostersTabNew.
  ///
  /// In en, this message translates to:
  /// **'New'**
  String get manageFostersTabNew;

  /// No description provided for @manageFostersTabFostering.
  ///
  /// In en, this message translates to:
  /// **'Fostering'**
  String get manageFostersTabFostering;

  /// No description provided for @manageFostersTabRecentlyFostered.
  ///
  /// In en, this message translates to:
  /// **'Recently fostered'**
  String get manageFostersTabRecentlyFostered;

  /// No description provided for @manageFostersTabInactive.
  ///
  /// In en, this message translates to:
  /// **'Inactive'**
  String get manageFostersTabInactive;

  /// No description provided for @manageFostersTabAll.
  ///
  /// In en, this message translates to:
  /// **'All'**
  String get manageFostersTabAll;

  /// No description provided for @manageFostersStatusFostering.
  ///
  /// In en, this message translates to:
  /// **'Fostering'**
  String get manageFostersStatusFostering;

  /// No description provided for @manageFostersEmptyTab.
  ///
  /// In en, this message translates to:
  /// **'No fosters match this tab'**
  String get manageFostersEmptyTab;

  /// No description provided for @manageFostersRecentlyFosteredPlaceholder.
  ///
  /// In en, this message translates to:
  /// **'Recently ended foster placements will appear here once session history is available.'**
  String get manageFostersRecentlyFosteredPlaceholder;

  /// No description provided for @manageFostersApprovalFiltersLabel.
  ///
  /// In en, this message translates to:
  /// **'Approval filters'**
  String get manageFostersApprovalFiltersLabel;

  /// No description provided for @manageFostersFilterUnderReview.
  ///
  /// In en, this message translates to:
  /// **'Under review'**
  String get manageFostersFilterUnderReview;

  /// No description provided for @manageFostersFilterApproved.
  ///
  /// In en, this message translates to:
  /// **'Approved'**
  String get manageFostersFilterApproved;

  /// No description provided for @manageFostersFilterArchived.
  ///
  /// In en, this message translates to:
  /// **'Archived'**
  String get manageFostersFilterArchived;

  /// No description provided for @manageFostersApprovalApprove.
  ///
  /// In en, this message translates to:
  /// **'Approve'**
  String get manageFostersApprovalApprove;

  /// No description provided for @manageFostersApprovalDecline.
  ///
  /// In en, this message translates to:
  /// **'Decline'**
  String get manageFostersApprovalDecline;

  /// No description provided for @manageFostersApprovalArchive.
  ///
  /// In en, this message translates to:
  /// **'Archive'**
  String get manageFostersApprovalArchive;

  /// No description provided for @manageFostersApprovalStateUnderReview.
  ///
  /// In en, this message translates to:
  /// **'Under review'**
  String get manageFostersApprovalStateUnderReview;

  /// No description provided for @manageFostersApprovalStateApproved.
  ///
  /// In en, this message translates to:
  /// **'Approved'**
  String get manageFostersApprovalStateApproved;

  /// No description provided for @manageFostersApprovalStateDeclined.
  ///
  /// In en, this message translates to:
  /// **'Declined'**
  String get manageFostersApprovalStateDeclined;

  /// No description provided for @manageFostersApprovalStateArchived.
  ///
  /// In en, this message translates to:
  /// **'Archived'**
  String get manageFostersApprovalStateArchived;

  /// No description provided for @manageFostersMergeIntoAccount.
  ///
  /// In en, this message translates to:
  /// **'Link to registered account'**
  String get manageFostersMergeIntoAccount;

  /// No description provided for @manageFostersMergeSelectAccount.
  ///
  /// In en, this message translates to:
  /// **'Select registered account'**
  String get manageFostersMergeSelectAccount;

  /// No description provided for @manageFostersMergeConfirmTitle.
  ///
  /// In en, this message translates to:
  /// **'Link foster record?'**
  String get manageFostersMergeConfirmTitle;

  /// No description provided for @manageFostersMergeConfirmBody.
  ///
  /// In en, this message translates to:
  /// **'Link {manualName} to the registered account for {registeredName}? Shelter notes stay on this relationship.'**
  String manageFostersMergeConfirmBody(
    String manualName,
    String registeredName,
  );

  /// No description provided for @manageFostersMergeConfirmAction.
  ///
  /// In en, this message translates to:
  /// **'Link account'**
  String get manageFostersMergeConfirmAction;

  /// No description provided for @manageFostersMergeSuccess.
  ///
  /// In en, this message translates to:
  /// **'Foster record linked to registered account'**
  String get manageFostersMergeSuccess;

  /// No description provided for @manageFostersMergeNoMatch.
  ///
  /// In en, this message translates to:
  /// **'No registered account matches this email'**
  String get manageFostersMergeNoMatch;

  /// No description provided for @manageFostersLinkedAccount.
  ///
  /// In en, this message translates to:
  /// **'Linked account'**
  String get manageFostersLinkedAccount;

  /// No description provided for @manageFostersOutreachOptOut.
  ///
  /// In en, this message translates to:
  /// **'Outreach opt-out'**
  String get manageFostersOutreachOptOut;

  /// No description provided for @manageFostersRecordOutreachOptOut.
  ///
  /// In en, this message translates to:
  /// **'Record outreach opt-out'**
  String get manageFostersRecordOutreachOptOut;

  /// No description provided for @manageFostersClearOutreachOptOut.
  ///
  /// In en, this message translates to:
  /// **'Clear outreach opt-out'**
  String get manageFostersClearOutreachOptOut;

  /// No description provided for @manageFostersRetentionShelterFosterRelationship.
  ///
  /// In en, this message translates to:
  /// **'Shelter foster relationship'**
  String get manageFostersRetentionShelterFosterRelationship;

  /// No description provided for @manageFostersRetentionDeclinedArchived.
  ///
  /// In en, this message translates to:
  /// **'Declined / archived'**
  String get manageFostersRetentionDeclinedArchived;

  /// No description provided for @manageFostersRetentionManualContact.
  ///
  /// In en, this message translates to:
  /// **'Manual contact'**
  String get manageFostersRetentionManualContact;

  /// No description provided for @fosterSelfPrefsTitle.
  ///
  /// In en, this message translates to:
  /// **'Your visibility preferences'**
  String get fosterSelfPrefsTitle;

  /// No description provided for @fosterSelfPrefsYourCard.
  ///
  /// In en, this message translates to:
  /// **'Your card'**
  String get fosterSelfPrefsYourCard;

  /// No description provided for @fosterSelfPrefsVisibleToLabel.
  ///
  /// In en, this message translates to:
  /// **'Who can see your foster card'**
  String get fosterSelfPrefsVisibleToLabel;

  /// No description provided for @fosterSelfPrefsVisibleToOtherFosters.
  ///
  /// In en, this message translates to:
  /// **'Other fosters'**
  String get fosterSelfPrefsVisibleToOtherFosters;

  /// No description provided for @fosterSelfPrefsVisibleToAdmins.
  ///
  /// In en, this message translates to:
  /// **'Admins only'**
  String get fosterSelfPrefsVisibleToAdmins;

  /// No description provided for @fosterSelfPrefsVisibleToBoth.
  ///
  /// In en, this message translates to:
  /// **'Fosters and admins'**
  String get fosterSelfPrefsVisibleToBoth;

  /// No description provided for @fosterSelfPrefsVisibleToNobody.
  ///
  /// In en, this message translates to:
  /// **'Nobody'**
  String get fosterSelfPrefsVisibleToNobody;

  /// No description provided for @fosterSelfPrefsAddressVisibilityLabel.
  ///
  /// In en, this message translates to:
  /// **'Address visibility'**
  String get fosterSelfPrefsAddressVisibilityLabel;

  /// No description provided for @fosterSelfPrefsAddressFull.
  ///
  /// In en, this message translates to:
  /// **'Full address'**
  String get fosterSelfPrefsAddressFull;

  /// No description provided for @fosterSelfPrefsAddressTown.
  ///
  /// In en, this message translates to:
  /// **'Town only'**
  String get fosterSelfPrefsAddressTown;

  /// No description provided for @fosterSelfPrefsAddressHidden.
  ///
  /// In en, this message translates to:
  /// **'Hidden'**
  String get fosterSelfPrefsAddressHidden;

  /// No description provided for @fosterSelfPrefsContactVisibilityLabel.
  ///
  /// In en, this message translates to:
  /// **'Contact details visibility'**
  String get fosterSelfPrefsContactVisibilityLabel;

  /// No description provided for @fosterSelfPrefsContactEmail.
  ///
  /// In en, this message translates to:
  /// **'Email only'**
  String get fosterSelfPrefsContactEmail;

  /// No description provided for @fosterSelfPrefsContactPhone.
  ///
  /// In en, this message translates to:
  /// **'Phone only'**
  String get fosterSelfPrefsContactPhone;

  /// No description provided for @fosterSelfPrefsContactNeither.
  ///
  /// In en, this message translates to:
  /// **'Neither'**
  String get fosterSelfPrefsContactNeither;

  /// No description provided for @fosterSelfPrefsContactBoth.
  ///
  /// In en, this message translates to:
  /// **'Email and phone'**
  String get fosterSelfPrefsContactBoth;

  /// No description provided for @fosterSelfPrefsMessageChannelLabel.
  ///
  /// In en, this message translates to:
  /// **'Message notifications'**
  String get fosterSelfPrefsMessageChannelLabel;

  /// No description provided for @fosterWithdrawAgreementTitle.
  ///
  /// In en, this message translates to:
  /// **'Withdraw agreement'**
  String get fosterWithdrawAgreementTitle;

  /// No description provided for @fosterWithdrawAgreementWarning.
  ///
  /// In en, this message translates to:
  /// **'Withdrawing your agreement to follow organisation rules will flag your active fostering sessions for admin review and notify all organisation admins. This action is difficult to undo.'**
  String get fosterWithdrawAgreementWarning;

  /// No description provided for @fosterWithdrawAgreementConfirmLabel.
  ///
  /// In en, this message translates to:
  /// **'Type withdraw to confirm'**
  String get fosterWithdrawAgreementConfirmLabel;

  /// No description provided for @fosterWithdrawAgreementConfirmHint.
  ///
  /// In en, this message translates to:
  /// **'withdraw'**
  String get fosterWithdrawAgreementConfirmHint;

  /// No description provided for @fosterWithdrawAgreementSubmit.
  ///
  /// In en, this message translates to:
  /// **'Confirm withdrawal'**
  String get fosterWithdrawAgreementSubmit;

  /// No description provided for @fosterWithdrawAgreementSuccess.
  ///
  /// In en, this message translates to:
  /// **'Agreement withdrawn. Admins have been notified.'**
  String get fosterWithdrawAgreementSuccess;

  /// No description provided for @fosterRulesAgreementLabel.
  ///
  /// In en, this message translates to:
  /// **'I agree to follow organisation rules and terms'**
  String get fosterRulesAgreementLabel;

  /// No description provided for @fosterRequestsTitle.
  ///
  /// In en, this message translates to:
  /// **'Foster requests'**
  String get fosterRequestsTitle;

  /// No description provided for @fosterRequestsDescription.
  ///
  /// In en, this message translates to:
  /// **'Send structured outreach to approved foster families and track their responses.'**
  String get fosterRequestsDescription;

  /// No description provided for @fosterRequestsEmpty.
  ///
  /// In en, this message translates to:
  /// **'No foster requests yet. Send one when you need help placing pets.'**
  String get fosterRequestsEmpty;

  /// No description provided for @fosterRequestSendNew.
  ///
  /// In en, this message translates to:
  /// **'Send foster request'**
  String get fosterRequestSendNew;

  /// No description provided for @fosterRequestSendDescription.
  ///
  /// In en, this message translates to:
  /// **'Choose pets that need placement and foster families to contact. You can save a draft or send immediately.'**
  String get fosterRequestSendDescription;

  /// No description provided for @fosterRequestMessageLabel.
  ///
  /// In en, this message translates to:
  /// **'Message'**
  String get fosterRequestMessageLabel;

  /// No description provided for @fosterRequestMessageHint.
  ///
  /// In en, this message translates to:
  /// **'Describe what help you need and any timing details'**
  String get fosterRequestMessageHint;

  /// No description provided for @fosterRequestMessageRequired.
  ///
  /// In en, this message translates to:
  /// **'Message is required'**
  String get fosterRequestMessageRequired;

  /// No description provided for @fosterRequestSelectPets.
  ///
  /// In en, this message translates to:
  /// **'Pets needing foster care'**
  String get fosterRequestSelectPets;

  /// No description provided for @fosterRequestSelectFosters.
  ///
  /// In en, this message translates to:
  /// **'Foster families to contact'**
  String get fosterRequestSelectFosters;

  /// No description provided for @fosterRequestNoPets.
  ///
  /// In en, this message translates to:
  /// **'No active pets available for this request'**
  String get fosterRequestNoPets;

  /// No description provided for @fosterRequestNoEligibleFosters.
  ///
  /// In en, this message translates to:
  /// **'No approved foster families without outreach opt-out are available'**
  String get fosterRequestNoEligibleFosters;

  /// No description provided for @fosterRequestSelectionRequired.
  ///
  /// In en, this message translates to:
  /// **'Select at least one pet and one foster family'**
  String get fosterRequestSelectionRequired;

  /// No description provided for @fosterRequestSaveDraft.
  ///
  /// In en, this message translates to:
  /// **'Save draft'**
  String get fosterRequestSaveDraft;

  /// No description provided for @fosterRequestSendNow.
  ///
  /// In en, this message translates to:
  /// **'Send now'**
  String get fosterRequestSendNow;

  /// No description provided for @fosterRequestDraftSaved.
  ///
  /// In en, this message translates to:
  /// **'Foster request saved as draft'**
  String get fosterRequestDraftSaved;

  /// No description provided for @fosterRequestSendSuccess.
  ///
  /// In en, this message translates to:
  /// **'Foster request sent'**
  String get fosterRequestSendSuccess;

  /// No description provided for @fosterRequestStatusDraft.
  ///
  /// In en, this message translates to:
  /// **'Draft'**
  String get fosterRequestStatusDraft;

  /// No description provided for @fosterRequestStatusSent.
  ///
  /// In en, this message translates to:
  /// **'Sent'**
  String get fosterRequestStatusSent;

  /// No description provided for @fosterRequestStatusCancelled.
  ///
  /// In en, this message translates to:
  /// **'Cancelled'**
  String get fosterRequestStatusCancelled;

  /// No description provided for @fosterRequestPetsLabel.
  ///
  /// In en, this message translates to:
  /// **'Pets: {names}'**
  String fosterRequestPetsLabel(String names);

  /// No description provided for @fosterRequestTargetsSummary.
  ///
  /// In en, this message translates to:
  /// **'{targetCount} targets · {canHelp} can help · {cannotHelp} cannot help · {pending} pending'**
  String fosterRequestTargetsSummary(
    int targetCount,
    int canHelp,
    int cannotHelp,
    int pending,
  );

  /// No description provided for @fosterRequestDetailTitle.
  ///
  /// In en, this message translates to:
  /// **'Foster request'**
  String get fosterRequestDetailTitle;

  /// No description provided for @fosterRequestPetsSection.
  ///
  /// In en, this message translates to:
  /// **'Pets'**
  String get fosterRequestPetsSection;

  /// No description provided for @fosterRequestTargetsSection.
  ///
  /// In en, this message translates to:
  /// **'Foster families contacted'**
  String get fosterRequestTargetsSection;

  /// No description provided for @fosterRequestResponsesSection.
  ///
  /// In en, this message translates to:
  /// **'Responses'**
  String get fosterRequestResponsesSection;

  /// No description provided for @fosterRequestNoResponses.
  ///
  /// In en, this message translates to:
  /// **'No responses yet'**
  String get fosterRequestNoResponses;

  /// No description provided for @fosterRequestResponseCanHelp.
  ///
  /// In en, this message translates to:
  /// **'Can help'**
  String get fosterRequestResponseCanHelp;

  /// No description provided for @fosterRequestResponseCannotHelp.
  ///
  /// In en, this message translates to:
  /// **'Cannot help'**
  String get fosterRequestResponseCannotHelp;

  /// No description provided for @fosterRequestResponsePending.
  ///
  /// In en, this message translates to:
  /// **'Pending'**
  String get fosterRequestResponsePending;

  /// No description provided for @fosterRequestEarliestAvailability.
  ///
  /// In en, this message translates to:
  /// **'Available from {date}'**
  String fosterRequestEarliestAvailability(String date);

  /// No description provided for @fosterRequestRespondTitle.
  ///
  /// In en, this message translates to:
  /// **'Respond to foster request'**
  String get fosterRequestRespondTitle;

  /// No description provided for @fosterRequestRespondDescription.
  ///
  /// In en, this message translates to:
  /// **'Let the shelter know whether you can help and when you could start.'**
  String get fosterRequestRespondDescription;

  /// No description provided for @fosterRequestEarliestAvailabilityLabel.
  ///
  /// In en, this message translates to:
  /// **'Earliest availability'**
  String get fosterRequestEarliestAvailabilityLabel;

  /// No description provided for @fosterRequestSelectDate.
  ///
  /// In en, this message translates to:
  /// **'Select a date'**
  String get fosterRequestSelectDate;

  /// No description provided for @fosterRequestAvailabilityRequired.
  ///
  /// In en, this message translates to:
  /// **'Earliest availability is required when you can help'**
  String get fosterRequestAvailabilityRequired;

  /// No description provided for @fosterRequestRespondMessageLabel.
  ///
  /// In en, this message translates to:
  /// **'Message (optional)'**
  String get fosterRequestRespondMessageLabel;

  /// No description provided for @fosterRequestRespondMessageHint.
  ///
  /// In en, this message translates to:
  /// **'Share timing, capacity, or questions for the shelter'**
  String get fosterRequestRespondMessageHint;

  /// No description provided for @fosterRequestRespondSubmit.
  ///
  /// In en, this message translates to:
  /// **'Submit response'**
  String get fosterRequestRespondSubmit;

  /// No description provided for @fosterRequestRespondSuccess.
  ///
  /// In en, this message translates to:
  /// **'Response submitted'**
  String get fosterRequestRespondSuccess;

  /// No description provided for @noFosterParents.
  ///
  /// In en, this message translates to:
  /// **'No foster parents yet'**
  String get noFosterParents;

  /// No description provided for @addFosterParent.
  ///
  /// In en, this message translates to:
  /// **'Add foster parent'**
  String get addFosterParent;

  /// No description provided for @addFosterParentDescription.
  ///
  /// In en, this message translates to:
  /// **'Add someone who fosters without an app account. You can assign pets to them in a later step.'**
  String get addFosterParentDescription;

  /// No description provided for @fosterParentDisplayName.
  ///
  /// In en, this message translates to:
  /// **'Display name'**
  String get fosterParentDisplayName;

  /// No description provided for @fosterParentNoAccount.
  ///
  /// In en, this message translates to:
  /// **'No account'**
  String get fosterParentNoAccount;

  /// No description provided for @fosterParentCreated.
  ///
  /// In en, this message translates to:
  /// **'Foster parent added'**
  String get fosterParentCreated;

  /// No description provided for @fosterParentDeleted.
  ///
  /// In en, this message translates to:
  /// **'Foster parent removed'**
  String get fosterParentDeleted;

  /// No description provided for @deleteFosterParent.
  ///
  /// In en, this message translates to:
  /// **'Remove foster parent'**
  String get deleteFosterParent;

  /// No description provided for @deleteFosterParentConfirm.
  ///
  /// In en, this message translates to:
  /// **'Remove {name} from the foster parent directory?'**
  String deleteFosterParentConfirm(String name);

  /// No description provided for @fosterPlacement.
  ///
  /// In en, this message translates to:
  /// **'Foster placement'**
  String get fosterPlacement;

  /// No description provided for @fosterPlacementNotInFoster.
  ///
  /// In en, this message translates to:
  /// **'This pet is not currently in foster care.'**
  String get fosterPlacementNotInFoster;

  /// No description provided for @fosterPlacementNotInFosterShort.
  ///
  /// In en, this message translates to:
  /// **'Not in foster'**
  String get fosterPlacementNotInFosterShort;

  /// No description provided for @startFosterPlacement.
  ///
  /// In en, this message translates to:
  /// **'Start foster placement'**
  String get startFosterPlacement;

  /// No description provided for @startFosterPlacementDescription.
  ///
  /// In en, this message translates to:
  /// **'Invite a foster parent to care for {petName}. They must accept before the placement begins.'**
  String startFosterPlacementDescription(String petName);

  /// No description provided for @fosterPlacementStarted.
  ///
  /// In en, this message translates to:
  /// **'Foster placement request sent'**
  String get fosterPlacementStarted;

  /// No description provided for @endFosterPlacement.
  ///
  /// In en, this message translates to:
  /// **'End foster period'**
  String get endFosterPlacement;

  /// No description provided for @endFosterPlacementConfirm.
  ///
  /// In en, this message translates to:
  /// **'End the foster period for {petName}? The pet returns to organisation custody.'**
  String endFosterPlacementConfirm(String petName);

  /// No description provided for @fosterPlacementEnded.
  ///
  /// In en, this message translates to:
  /// **'Foster period ended'**
  String get fosterPlacementEnded;

  /// No description provided for @fosterPlacementPending.
  ///
  /// In en, this message translates to:
  /// **'Pending acceptance'**
  String get fosterPlacementPending;

  /// No description provided for @fosterPlacementInProgress.
  ///
  /// In en, this message translates to:
  /// **'In foster care'**
  String get fosterPlacementInProgress;

  /// No description provided for @fosterPlacementStatus.
  ///
  /// In en, this message translates to:
  /// **'Status: {status}'**
  String fosterPlacementStatus(String status);

  /// No description provided for @fosterPlacementAssignedTo.
  ///
  /// In en, this message translates to:
  /// **'Foster parent: {name}'**
  String fosterPlacementAssignedTo(String name);

  /// No description provided for @fosterPlacementStartDate.
  ///
  /// In en, this message translates to:
  /// **'Start date: {date}'**
  String fosterPlacementStartDate(String date);

  /// No description provided for @noFosterParentsWithAccounts.
  ///
  /// In en, this message translates to:
  /// **'Add a foster parent with an app account first (invite by email).'**
  String get noFosterParentsWithAccounts;

  /// No description provided for @pendingFosterPlacements.
  ///
  /// In en, this message translates to:
  /// **'Pending foster placements'**
  String get pendingFosterPlacements;

  /// No description provided for @fosterPlacementInviteFrom.
  ///
  /// In en, this message translates to:
  /// **'From {orgName}'**
  String fosterPlacementInviteFrom(String orgName);

  /// No description provided for @fosterPlacementAccepted.
  ///
  /// In en, this message translates to:
  /// **'Foster placement accepted'**
  String get fosterPlacementAccepted;

  /// No description provided for @fosterPlacementDeclined.
  ///
  /// In en, this message translates to:
  /// **'Foster placement declined'**
  String get fosterPlacementDeclined;

  /// No description provided for @fosteringSessionDetailTitle.
  ///
  /// In en, this message translates to:
  /// **'Fostering session'**
  String get fosteringSessionDetailTitle;

  /// No description provided for @fosteringSessionManage.
  ///
  /// In en, this message translates to:
  /// **'Manage fostering session'**
  String get fosteringSessionManage;

  /// No description provided for @fosteringSessionStatusPendingAcceptance.
  ///
  /// In en, this message translates to:
  /// **'Pending acceptance'**
  String get fosteringSessionStatusPendingAcceptance;

  /// No description provided for @fosteringSessionStatusPreparation.
  ///
  /// In en, this message translates to:
  /// **'Preparation'**
  String get fosteringSessionStatusPreparation;

  /// No description provided for @fosteringSessionStatusReadyToStart.
  ///
  /// In en, this message translates to:
  /// **'Ready to start'**
  String get fosteringSessionStatusReadyToStart;

  /// No description provided for @fosteringSessionStatusActive.
  ///
  /// In en, this message translates to:
  /// **'Active'**
  String get fosteringSessionStatusActive;

  /// No description provided for @fosteringSessionStatusEndPending.
  ///
  /// In en, this message translates to:
  /// **'End pending confirmation'**
  String get fosteringSessionStatusEndPending;

  /// No description provided for @fosteringSessionStatusAdoptionInProgress.
  ///
  /// In en, this message translates to:
  /// **'Adoption in progress'**
  String get fosteringSessionStatusAdoptionInProgress;

  /// No description provided for @fosteringSessionStatusReturned.
  ///
  /// In en, this message translates to:
  /// **'Returned to shelter'**
  String get fosteringSessionStatusReturned;

  /// No description provided for @fosteringSessionStatusTransferred.
  ///
  /// In en, this message translates to:
  /// **'Transferred'**
  String get fosteringSessionStatusTransferred;

  /// No description provided for @fosteringSessionStatusConvertedToAdoption.
  ///
  /// In en, this message translates to:
  /// **'Converted to adoption'**
  String get fosteringSessionStatusConvertedToAdoption;

  /// No description provided for @fosteringSessionStatusCancelled.
  ///
  /// In en, this message translates to:
  /// **'Cancelled'**
  String get fosteringSessionStatusCancelled;

  /// No description provided for @fosteringSessionPreparationTitle.
  ///
  /// In en, this message translates to:
  /// **'Preparation checklist'**
  String get fosteringSessionPreparationTitle;

  /// No description provided for @fosteringSessionPreparationPlaceholder.
  ///
  /// In en, this message translates to:
  /// **'Track shelter preparation steps before handover. Full checklist tracking arrives in a later release.'**
  String get fosteringSessionPreparationPlaceholder;

  /// No description provided for @fosteringSessionChecklistDescription.
  ///
  /// In en, this message translates to:
  /// **'Track foster readiness items from your organisation templates.'**
  String get fosteringSessionChecklistDescription;

  /// No description provided for @fosteringSessionChecklistEmpty.
  ///
  /// In en, this message translates to:
  /// **'No checklist items configured yet.'**
  String get fosteringSessionChecklistEmpty;

  /// No description provided for @fosteringSessionChecklistRequired.
  ///
  /// In en, this message translates to:
  /// **'Required'**
  String get fosteringSessionChecklistRequired;

  /// No description provided for @fosteringSessionRegisterExport.
  ///
  /// In en, this message translates to:
  /// **'View register export'**
  String get fosteringSessionRegisterExport;

  /// No description provided for @fosteringSessionRegisterExportTitle.
  ///
  /// In en, this message translates to:
  /// **'Foster register export'**
  String get fosteringSessionRegisterExportTitle;

  /// No description provided for @fosteringSessionExpediteAdoption.
  ///
  /// In en, this message translates to:
  /// **'Complete visit & start adoption today'**
  String get fosteringSessionExpediteAdoption;

  /// No description provided for @fosteringSessionExpediteAdoptionSuccess.
  ///
  /// In en, this message translates to:
  /// **'Visit completed and adoption journey started'**
  String get fosteringSessionExpediteAdoptionSuccess;

  /// No description provided for @fosteringSessionStartAdoptionSuccess.
  ///
  /// In en, this message translates to:
  /// **'Adoption journey started'**
  String get fosteringSessionStartAdoptionSuccess;

  /// No description provided for @fosteringSessionVisitPathBlocked.
  ///
  /// In en, this message translates to:
  /// **'Adoption cannot start yet: {reason}'**
  String fosteringSessionVisitPathBlocked(String reason);

  /// No description provided for @fosteringSessionChecklistSupplies.
  ///
  /// In en, this message translates to:
  /// **'Confirm supplies and equipment are ready'**
  String get fosteringSessionChecklistSupplies;

  /// No description provided for @fosteringSessionChecklistMedical.
  ///
  /// In en, this message translates to:
  /// **'Review medical records and medications'**
  String get fosteringSessionChecklistMedical;

  /// No description provided for @fosteringSessionChecklistTransport.
  ///
  /// In en, this message translates to:
  /// **'Arrange transport to the foster home'**
  String get fosteringSessionChecklistTransport;

  /// No description provided for @fosteringSessionChecklistHandover.
  ///
  /// In en, this message translates to:
  /// **'Schedule handover with the foster family'**
  String get fosteringSessionChecklistHandover;

  /// No description provided for @fosteringSessionDualStartTitle.
  ///
  /// In en, this message translates to:
  /// **'Dual-start confirmation'**
  String get fosteringSessionDualStartTitle;

  /// No description provided for @fosteringSessionShelterStartLabel.
  ///
  /// In en, this message translates to:
  /// **'Shelter confirms handover'**
  String get fosteringSessionShelterStartLabel;

  /// No description provided for @fosteringSessionFosterStartLabel.
  ///
  /// In en, this message translates to:
  /// **'Foster confirms pickup'**
  String get fosteringSessionFosterStartLabel;

  /// No description provided for @fosteringSessionAwaitingConfirmation.
  ///
  /// In en, this message translates to:
  /// **'Awaiting confirmation'**
  String get fosteringSessionAwaitingConfirmation;

  /// No description provided for @fosteringSessionConfirmedAt.
  ///
  /// In en, this message translates to:
  /// **'Confirmed {timestamp}'**
  String fosteringSessionConfirmedAt(String timestamp);

  /// No description provided for @fosteringSessionStartPreparation.
  ///
  /// In en, this message translates to:
  /// **'Start preparation'**
  String get fosteringSessionStartPreparation;

  /// No description provided for @fosteringSessionMarkReady.
  ///
  /// In en, this message translates to:
  /// **'Mark ready to start'**
  String get fosteringSessionMarkReady;

  /// No description provided for @fosteringSessionConfirmShelterStart.
  ///
  /// In en, this message translates to:
  /// **'Confirm shelter handover'**
  String get fosteringSessionConfirmShelterStart;

  /// No description provided for @fosteringSessionConfirmFosterStart.
  ///
  /// In en, this message translates to:
  /// **'Confirm foster pickup'**
  String get fosteringSessionConfirmFosterStart;

  /// No description provided for @fosteringSessionRequestEnd.
  ///
  /// In en, this message translates to:
  /// **'Request end of session'**
  String get fosteringSessionRequestEnd;

  /// No description provided for @fosteringSessionEndReturned.
  ///
  /// In en, this message translates to:
  /// **'Confirm return to shelter'**
  String get fosteringSessionEndReturned;

  /// No description provided for @fosteringSessionEndCancelled.
  ///
  /// In en, this message translates to:
  /// **'Cancel session'**
  String get fosteringSessionEndCancelled;

  /// No description provided for @fosteringSessionTransitionSuccess.
  ///
  /// In en, this message translates to:
  /// **'Session updated'**
  String get fosteringSessionTransitionSuccess;

  /// No description provided for @fosteringSessionShelterStartSuccess.
  ///
  /// In en, this message translates to:
  /// **'Shelter handover confirmed'**
  String get fosteringSessionShelterStartSuccess;

  /// No description provided for @fosteringSessionFosterStartSuccess.
  ///
  /// In en, this message translates to:
  /// **'Foster pickup confirmed'**
  String get fosteringSessionFosterStartSuccess;

  /// No description provided for @fosteringSessionRequestEndSuccess.
  ///
  /// In en, this message translates to:
  /// **'End confirmation requested'**
  String get fosteringSessionRequestEndSuccess;

  /// No description provided for @fosteringSessionEndSuccess.
  ///
  /// In en, this message translates to:
  /// **'Fostering session ended'**
  String get fosteringSessionEndSuccess;

  /// No description provided for @fosteringSessionEndPendingDescription.
  ///
  /// In en, this message translates to:
  /// **'The foster period is ending. Confirm how the pet returns to shelter custody.'**
  String get fosteringSessionEndPendingDescription;

  /// No description provided for @fosteringSessionEndConfirmTitle.
  ///
  /// In en, this message translates to:
  /// **'End fostering session?'**
  String get fosteringSessionEndConfirmTitle;

  /// No description provided for @fosteringSessionEndConfirmReturned.
  ///
  /// In en, this message translates to:
  /// **'Confirm the pet has returned to shelter custody and close this session.'**
  String get fosteringSessionEndConfirmReturned;

  /// No description provided for @fosteringSessionEndConfirmCancelled.
  ///
  /// In en, this message translates to:
  /// **'Cancel this fostering session without marking a return handover.'**
  String get fosteringSessionEndConfirmCancelled;

  /// No description provided for @startAdoption.
  ///
  /// In en, this message translates to:
  /// **'Start adoption'**
  String get startAdoption;

  /// No description provided for @startAdoptionDescription.
  ///
  /// In en, this message translates to:
  /// **'Begin the adoption process for {petName}. You can add optional pre-adoption conditions (e.g. neutering) before the foster parent confirms.'**
  String startAdoptionDescription(String petName);

  /// No description provided for @adoptionConditions.
  ///
  /// In en, this message translates to:
  /// **'Pre-adoption conditions'**
  String get adoptionConditions;

  /// No description provided for @adoptionConditionsHint.
  ///
  /// In en, this message translates to:
  /// **'Optional — e.g. must be neutered before adoption'**
  String get adoptionConditionsHint;

  /// No description provided for @adoptionStarted.
  ///
  /// In en, this message translates to:
  /// **'Adoption process started'**
  String get adoptionStarted;

  /// No description provided for @markAdoptionConditionsMet.
  ///
  /// In en, this message translates to:
  /// **'Mark conditions met'**
  String get markAdoptionConditionsMet;

  /// No description provided for @adoptionConditionsMet.
  ///
  /// In en, this message translates to:
  /// **'Pre-adoption conditions marked complete'**
  String get adoptionConditionsMet;

  /// No description provided for @waitingAdoptionConfirmation.
  ///
  /// In en, this message translates to:
  /// **'Awaiting foster confirmation'**
  String get waitingAdoptionConfirmation;

  /// No description provided for @pendingAdoptionConditions.
  ///
  /// In en, this message translates to:
  /// **'Pending pre-adoption conditions'**
  String get pendingAdoptionConditions;

  /// No description provided for @cancelAdoption.
  ///
  /// In en, this message translates to:
  /// **'Cancel adoption'**
  String get cancelAdoption;

  /// No description provided for @cancelAdoptionConfirm.
  ///
  /// In en, this message translates to:
  /// **'Cancel the adoption process for {petName}? The pet returns to organisation custody.'**
  String cancelAdoptionConfirm(String petName);

  /// No description provided for @adoptionCancelled.
  ///
  /// In en, this message translates to:
  /// **'Adoption cancelled'**
  String get adoptionCancelled;

  /// No description provided for @directAdopt.
  ///
  /// In en, this message translates to:
  /// **'Direct adopt'**
  String get directAdopt;

  /// No description provided for @directAdoptDescription.
  ///
  /// In en, this message translates to:
  /// **'Skip the foster period and invite {petName}\'s new owner to confirm adoption directly.'**
  String directAdoptDescription(String petName);

  /// No description provided for @pendingAdoptionConfirmations.
  ///
  /// In en, this message translates to:
  /// **'Pending adoptions'**
  String get pendingAdoptionConfirmations;

  /// No description provided for @confirmAdoption.
  ///
  /// In en, this message translates to:
  /// **'Confirm adoption'**
  String get confirmAdoption;

  /// No description provided for @confirmAdoptionDescription.
  ///
  /// In en, this message translates to:
  /// **'Confirm that you are adopting {petName}. Ownership will transfer to you.'**
  String confirmAdoptionDescription(String petName);

  /// No description provided for @adoptionConfirmed.
  ///
  /// In en, this message translates to:
  /// **'Adoption complete — you are now the owner'**
  String get adoptionConfirmed;

  /// No description provided for @assignedPets.
  ///
  /// In en, this message translates to:
  /// **'{count} pets assigned'**
  String assignedPets(int count);

  /// No description provided for @familyEvents.
  ///
  /// In en, this message translates to:
  /// **'Family Events'**
  String get familyEvents;

  /// No description provided for @noFamilyEvents.
  ///
  /// In en, this message translates to:
  /// **'No family events yet'**
  String get noFamilyEvents;

  /// No description provided for @addFamilyEvent.
  ///
  /// In en, this message translates to:
  /// **'Add Family Event'**
  String get addFamilyEvent;

  /// No description provided for @editFamilyEvent.
  ///
  /// In en, this message translates to:
  /// **'Edit Family Event'**
  String get editFamilyEvent;

  /// No description provided for @deleteFamilyEventConfirm.
  ///
  /// In en, this message translates to:
  /// **'Are you sure you want to delete this family event?'**
  String get deleteFamilyEventConfirm;

  /// No description provided for @assignedToMember.
  ///
  /// In en, this message translates to:
  /// **'Assigned to'**
  String get assignedToMember;

  /// No description provided for @unassigned.
  ///
  /// In en, this message translates to:
  /// **'Unassigned'**
  String get unassigned;

  /// No description provided for @fromDateLabel.
  ///
  /// In en, this message translates to:
  /// **'From date'**
  String get fromDateLabel;

  /// No description provided for @toDateLabel.
  ///
  /// In en, this message translates to:
  /// **'To date'**
  String get toDateLabel;

  /// No description provided for @optional.
  ///
  /// In en, this message translates to:
  /// **'optional'**
  String get optional;

  /// No description provided for @assignTo.
  ///
  /// In en, this message translates to:
  /// **'Assign to'**
  String get assignTo;

  /// No description provided for @assignToHint.
  ///
  /// In en, this message translates to:
  /// **'Optionally assign a member to this pet'**
  String get assignToHint;

  /// No description provided for @assignedMember.
  ///
  /// In en, this message translates to:
  /// **'Assigned member'**
  String get assignedMember;

  /// No description provided for @notAssigned.
  ///
  /// In en, this message translates to:
  /// **'Not assigned'**
  String get notAssigned;

  /// No description provided for @autoAssignedToYou.
  ///
  /// In en, this message translates to:
  /// **'You will be automatically assigned to this pet'**
  String get autoAssignedToYou;

  /// No description provided for @notSet.
  ///
  /// In en, this message translates to:
  /// **'Not set'**
  String get notSet;

  /// No description provided for @petOwnership.
  ///
  /// In en, this message translates to:
  /// **'Pet Ownership'**
  String get petOwnership;

  /// No description provided for @myPet.
  ///
  /// In en, this message translates to:
  /// **'My Pet'**
  String get myPet;

  /// No description provided for @orgPet.
  ///
  /// In en, this message translates to:
  /// **'Organisation Pet'**
  String get orgPet;

  /// No description provided for @petTimelineTitle.
  ///
  /// In en, this message translates to:
  /// **'Timeline'**
  String get petTimelineTitle;

  /// No description provided for @petTimelineTitleForPet.
  ///
  /// In en, this message translates to:
  /// **'{petName}\'s timeline'**
  String petTimelineTitleForPet(String petName);

  /// No description provided for @petTimelineNoData.
  ///
  /// In en, this message translates to:
  /// **'No data'**
  String get petTimelineNoData;

  /// No description provided for @petTimelineGapTitle.
  ///
  /// In en, this message translates to:
  /// **'Timeline gap'**
  String get petTimelineGapTitle;

  /// No description provided for @petTimelineGapExplanation.
  ///
  /// In en, this message translates to:
  /// **'No events are recorded for this period.'**
  String get petTimelineGapExplanation;

  /// No description provided for @petTimelineGapAddEvent.
  ///
  /// In en, this message translates to:
  /// **'Add an event for this period'**
  String get petTimelineGapAddEvent;

  /// No description provided for @petTimelineFillAction.
  ///
  /// In en, this message translates to:
  /// **'Fill'**
  String get petTimelineFillAction;

  /// No description provided for @petTimelineMoreActions.
  ///
  /// In en, this message translates to:
  /// **'More actions'**
  String get petTimelineMoreActions;

  /// No description provided for @petTimelineLoadError.
  ///
  /// In en, this message translates to:
  /// **'Could not load timeline'**
  String get petTimelineLoadError;

  /// No description provided for @petTimelineManualEntry.
  ///
  /// In en, this message translates to:
  /// **'Manual entry'**
  String get petTimelineManualEntry;

  /// No description provided for @petTimelineUnknownPerson.
  ///
  /// In en, this message translates to:
  /// **'Unknown'**
  String get petTimelineUnknownPerson;

  /// No description provided for @petTimelineCustodySegmentHidden.
  ///
  /// In en, this message translates to:
  /// **'Guardian custody'**
  String get petTimelineCustodySegmentHidden;

  /// No description provided for @petTimelineFosteringSession.
  ///
  /// In en, this message translates to:
  /// **'Fostering with {fosterName}'**
  String petTimelineFosteringSession(String fosterName);

  /// No description provided for @petTimelineCustodySegment.
  ///
  /// In en, this message translates to:
  /// **'Guardian: {guardianName}'**
  String petTimelineCustodySegment(String guardianName);

  /// No description provided for @petTimelineDateRange.
  ///
  /// In en, this message translates to:
  /// **'{startDate} – {endDate}'**
  String petTimelineDateRange(String startDate, String endDate);

  /// No description provided for @petTimelineFillTitle.
  ///
  /// In en, this message translates to:
  /// **'Add timeline entry for {petName}'**
  String petTimelineFillTitle(String petName);

  /// No description provided for @petTimelineFillTitleLabel.
  ///
  /// In en, this message translates to:
  /// **'Title'**
  String get petTimelineFillTitleLabel;

  /// No description provided for @petTimelineFillTitleRequired.
  ///
  /// In en, this message translates to:
  /// **'Title is required'**
  String get petTimelineFillTitleRequired;

  /// No description provided for @petTimelineFillDescriptionLabel.
  ///
  /// In en, this message translates to:
  /// **'Description'**
  String get petTimelineFillDescriptionLabel;

  /// No description provided for @petTimelineFillStartDateLabel.
  ///
  /// In en, this message translates to:
  /// **'Start date'**
  String get petTimelineFillStartDateLabel;

  /// No description provided for @petTimelineFillStartDateRequired.
  ///
  /// In en, this message translates to:
  /// **'Start date is required'**
  String get petTimelineFillStartDateRequired;

  /// No description provided for @petTimelineFillEndDateLabel.
  ///
  /// In en, this message translates to:
  /// **'End date'**
  String get petTimelineFillEndDateLabel;

  /// No description provided for @petTimelineFillError.
  ///
  /// In en, this message translates to:
  /// **'Could not save timeline entry'**
  String get petTimelineFillError;

  /// No description provided for @petTimelineJoinedAgatha.
  ///
  /// In en, this message translates to:
  /// **'Joined {appTitle}'**
  String petTimelineJoinedAgatha(String appTitle);

  /// No description provided for @deleteTimelineEntryConfirm.
  ///
  /// In en, this message translates to:
  /// **'Are you sure you want to delete this timeline entry?'**
  String get deleteTimelineEntryConfirm;

  /// No description provided for @bulkShare.
  ///
  /// In en, this message translates to:
  /// **'Bulk share'**
  String get bulkShare;

  /// No description provided for @bulkShareSelectHint.
  ///
  /// In en, this message translates to:
  /// **'Select pets to share'**
  String get bulkShareSelectHint;

  /// No description provided for @bulkShareAction.
  ///
  /// In en, this message translates to:
  /// **'Share selected'**
  String get bulkShareAction;

  /// No description provided for @bulkShareDone.
  ///
  /// In en, this message translates to:
  /// **'Share links created for selected pets'**
  String get bulkShareDone;

  /// No description provided for @bulkShareNoneSelected.
  ///
  /// In en, this message translates to:
  /// **'Select at least one pet'**
  String get bulkShareNoneSelected;

  /// No description provided for @sharePetsMenu.
  ///
  /// In en, this message translates to:
  /// **'Share pets…'**
  String get sharePetsMenu;

  /// No description provided for @shareSelectedPetsCount.
  ///
  /// In en, this message translates to:
  /// **'Share {count} pets'**
  String shareSelectedPetsCount(int count);

  /// No description provided for @selectAllPets.
  ///
  /// In en, this message translates to:
  /// **'Select all'**
  String get selectAllPets;

  /// No description provided for @deselectAllPets.
  ///
  /// In en, this message translates to:
  /// **'Deselect all'**
  String get deselectAllPets;

  /// No description provided for @moreActions.
  ///
  /// In en, this message translates to:
  /// **'More actions'**
  String get moreActions;

  /// No description provided for @pendingShares.
  ///
  /// In en, this message translates to:
  /// **'Pending Shares'**
  String get pendingShares;

  /// No description provided for @petSharedWithYou.
  ///
  /// In en, this message translates to:
  /// **'{guardianName} wants to share {petName} with you'**
  String petSharedWithYou(String guardianName, String petName);

  /// No description provided for @acceptShare.
  ///
  /// In en, this message translates to:
  /// **'Accept'**
  String get acceptShare;

  /// No description provided for @declineShare.
  ///
  /// In en, this message translates to:
  /// **'Decline'**
  String get declineShare;

  /// No description provided for @shareAccepted.
  ///
  /// In en, this message translates to:
  /// **'Share accepted'**
  String get shareAccepted;

  /// No description provided for @acceptShareTo.
  ///
  /// In en, this message translates to:
  /// **'Accept pet to…'**
  String get acceptShareTo;

  /// No description provided for @acceptShareToHint.
  ///
  /// In en, this message translates to:
  /// **'Choose where this shared pet should appear.'**
  String get acceptShareToHint;

  /// No description provided for @shareDeclined.
  ///
  /// In en, this message translates to:
  /// **'Share declined'**
  String get shareDeclined;

  /// No description provided for @sharedPets.
  ///
  /// In en, this message translates to:
  /// **'Shared Pets'**
  String get sharedPets;

  /// No description provided for @petsImCaringFor.
  ///
  /// In en, this message translates to:
  /// **'Pets I\'m caring for'**
  String get petsImCaringFor;

  /// No description provided for @sharedPetTitle.
  ///
  /// In en, this message translates to:
  /// **'Shared Pet'**
  String get sharedPetTitle;

  /// No description provided for @sharedPetNotFound.
  ///
  /// In en, this message translates to:
  /// **'Pet not found or share link expired'**
  String get sharedPetNotFound;

  /// No description provided for @sharedPetLoadFailed.
  ///
  /// In en, this message translates to:
  /// **'Failed to load shared pet'**
  String get sharedPetLoadFailed;

  /// No description provided for @goToPetCare.
  ///
  /// In en, this message translates to:
  /// **'Go to Pet Care'**
  String get goToPetCare;

  /// No description provided for @sharedPetAcceptPrompt.
  ///
  /// In en, this message translates to:
  /// **'Want to add this pet to your account?'**
  String get sharedPetAcceptPrompt;

  /// No description provided for @sharedPetAdding.
  ///
  /// In en, this message translates to:
  /// **'Adding...'**
  String get sharedPetAdding;

  /// No description provided for @sharePetSelectPet.
  ///
  /// In en, this message translates to:
  /// **'Select a pet'**
  String get sharePetSelectPet;

  /// No description provided for @shareInviteSectionTitle.
  ///
  /// In en, this message translates to:
  /// **'Invite by email'**
  String get shareInviteSectionTitle;

  /// No description provided for @shareInviteSinglePetHint.
  ///
  /// In en, this message translates to:
  /// **'Send an invitation to follow this pet.'**
  String get shareInviteSinglePetHint;

  /// No description provided for @shareInviteMultiPetHint.
  ///
  /// In en, this message translates to:
  /// **'Send one invitation covering {count} selected pets.'**
  String shareInviteMultiPetHint(int count);

  /// No description provided for @shareInviteRoleLabel.
  ///
  /// In en, this message translates to:
  /// **'Access role'**
  String get shareInviteRoleLabel;

  /// No description provided for @shareInviteRoleCarer.
  ///
  /// In en, this message translates to:
  /// **'Carer (view & log care)'**
  String get shareInviteRoleCarer;

  /// No description provided for @shareInviteSend.
  ///
  /// In en, this message translates to:
  /// **'Send invitation'**
  String get shareInviteSend;

  /// No description provided for @shareInviteSent.
  ///
  /// In en, this message translates to:
  /// **'Invitation sent'**
  String get shareInviteSent;

  /// No description provided for @shareInvitePendingSection.
  ///
  /// In en, this message translates to:
  /// **'Pending invitations'**
  String get shareInvitePendingSection;

  /// No description provided for @shareInvitePendingStatus.
  ///
  /// In en, this message translates to:
  /// **'Pending · {role}'**
  String shareInvitePendingStatus(String role);

  /// No description provided for @shareInviteCancel.
  ///
  /// In en, this message translates to:
  /// **'Cancel invitation'**
  String get shareInviteCancel;

  /// No description provided for @shareInviteCancelConfirm.
  ///
  /// In en, this message translates to:
  /// **'Cancel the invitation to {email}?'**
  String shareInviteCancelConfirm(String email);

  /// No description provided for @sharePetOrgNotAvailable.
  ///
  /// In en, this message translates to:
  /// **'Sharing is not available for organization inventory pets.'**
  String get sharePetOrgNotAvailable;

  /// No description provided for @shareInviteTitle.
  ///
  /// In en, this message translates to:
  /// **'Pet sharing invitation'**
  String get shareInviteTitle;

  /// No description provided for @shareInviteExpired.
  ///
  /// In en, this message translates to:
  /// **'This invitation has expired'**
  String get shareInviteExpired;

  /// No description provided for @shareInviteNotFound.
  ///
  /// In en, this message translates to:
  /// **'Invitation not found'**
  String get shareInviteNotFound;

  /// No description provided for @shareInviteLandingHeadline.
  ///
  /// In en, this message translates to:
  /// **'{inviterName} invited you to follow pets'**
  String shareInviteLandingHeadline(String inviterName);

  /// No description provided for @shareInviteLandingPets.
  ///
  /// In en, this message translates to:
  /// **'Pets: {petNames}'**
  String shareInviteLandingPets(String petNames);

  /// No description provided for @shareInviteLandingRole.
  ///
  /// In en, this message translates to:
  /// **'Role: {role}'**
  String shareInviteLandingRole(String role);

  /// No description provided for @shareInviteAcceptPrompt.
  ///
  /// In en, this message translates to:
  /// **'Accept this invitation to add the pets to your account.'**
  String get shareInviteAcceptPrompt;

  /// No description provided for @shareInviteAccept.
  ///
  /// In en, this message translates to:
  /// **'Accept invitation'**
  String get shareInviteAccept;

  /// No description provided for @shareInviteDecline.
  ///
  /// In en, this message translates to:
  /// **'Decline'**
  String get shareInviteDecline;

  /// No description provided for @shareInviteAccepted.
  ///
  /// In en, this message translates to:
  /// **'Invitation accepted'**
  String get shareInviteAccepted;

  /// No description provided for @shareInviteDeclined.
  ///
  /// In en, this message translates to:
  /// **'Invitation declined'**
  String get shareInviteDeclined;

  /// No description provided for @shareInviteAlreadyAccepted.
  ///
  /// In en, this message translates to:
  /// **'You have already accepted this invitation.'**
  String get shareInviteAlreadyAccepted;

  /// No description provided for @absenceInviteTitle.
  ///
  /// In en, this message translates to:
  /// **'Absence invitation'**
  String get absenceInviteTitle;

  /// No description provided for @absenceInviteHeadline.
  ///
  /// In en, this message translates to:
  /// **'{inviterName} invited you to help during an absence'**
  String absenceInviteHeadline(String inviterName);

  /// No description provided for @absenceInviteAccessScope.
  ///
  /// In en, this message translates to:
  /// **'Temporary care during an absence'**
  String get absenceInviteAccessScope;

  /// No description provided for @absenceInviteAccept.
  ///
  /// In en, this message translates to:
  /// **'Accept invitation'**
  String get absenceInviteAccept;

  /// No description provided for @absenceInviteAccepting.
  ///
  /// In en, this message translates to:
  /// **'Accepting…'**
  String get absenceInviteAccepting;

  /// No description provided for @absenceInviteLoadFailed.
  ///
  /// In en, this message translates to:
  /// **'Could not load this invitation. Try again.'**
  String get absenceInviteLoadFailed;

  /// No description provided for @absenceInviteAcceptFailed.
  ///
  /// In en, this message translates to:
  /// **'Could not accept this invitation. Try again.'**
  String get absenceInviteAcceptFailed;

  /// No description provided for @absenceInviteUnavailable.
  ///
  /// In en, this message translates to:
  /// **'Invitation unavailable'**
  String get absenceInviteUnavailable;

  /// Primary action on signed-out invite recipient previews.
  ///
  /// In en, this message translates to:
  /// **'Sign in or create an account'**
  String get inviteContinueWithAccount;

  /// No description provided for @inviteRecipientInvitedBy.
  ///
  /// In en, this message translates to:
  /// **'{inviterName} invited you'**
  String inviteRecipientInvitedBy(String inviterName);

  /// No description provided for @inviteRecipientHousehold.
  ///
  /// In en, this message translates to:
  /// **'Household: {name}'**
  String inviteRecipientHousehold(String name);

  /// No description provided for @inviteRecipientAccessScope.
  ///
  /// In en, this message translates to:
  /// **'Access: {scope}'**
  String inviteRecipientAccessScope(String scope);

  /// Fallback when a public share preview omits the inviter display name.
  ///
  /// In en, this message translates to:
  /// **'A pet parent'**
  String get sharedPetLinkIdentityUnavailable;

  /// No description provided for @sharedPetAgeMonths.
  ///
  /// In en, this message translates to:
  /// **'{count, plural, =1{1 month} other{{count} months}}'**
  String sharedPetAgeMonths(int count);

  /// No description provided for @sharedPetAgeYearsOne.
  ///
  /// In en, this message translates to:
  /// **'1 year'**
  String get sharedPetAgeYearsOne;

  /// No description provided for @sharedPetAgeYearsFormatted.
  ///
  /// In en, this message translates to:
  /// **'{formattedYears} years'**
  String sharedPetAgeYearsFormatted(String formattedYears);

  /// No description provided for @shareAcceptFailed.
  ///
  /// In en, this message translates to:
  /// **'We couldn\'t accept this share. Try again.'**
  String get shareAcceptFailed;

  /// No description provided for @shareInviteDecisionFailed.
  ///
  /// In en, this message translates to:
  /// **'We couldn\'t complete this invitation. Try again.'**
  String get shareInviteDecisionFailed;

  /// Title when post-login experience resolution fails to load pets.
  ///
  /// In en, this message translates to:
  /// **'We couldn\'t load your pets'**
  String get entryResolutionFailed;

  /// No description provided for @invited.
  ///
  /// In en, this message translates to:
  /// **'Invited'**
  String get invited;

  /// No description provided for @pendingInvite.
  ///
  /// In en, this message translates to:
  /// **'Pending'**
  String get pendingInvite;

  /// No description provided for @hideSharedPet.
  ///
  /// In en, this message translates to:
  /// **'Hide Pet'**
  String get hideSharedPet;

  /// No description provided for @hide.
  ///
  /// In en, this message translates to:
  /// **'Hide'**
  String get hide;

  /// No description provided for @unhide.
  ///
  /// In en, this message translates to:
  /// **'Unhide'**
  String get unhide;

  /// No description provided for @hideSharedPetConfirm.
  ///
  /// In en, this message translates to:
  /// **'Hide {petName}? You won\'t see it in your list, events, or notifications. You can unhide it later from the organisation page.'**
  String hideSharedPetConfirm(String petName);

  /// No description provided for @petHidden.
  ///
  /// In en, this message translates to:
  /// **'{petName} has been hidden'**
  String petHidden(String petName);

  /// No description provided for @petUnhidden.
  ///
  /// In en, this message translates to:
  /// **'{petName} is now visible again'**
  String petUnhidden(String petName);

  /// No description provided for @hiddenSharedPets.
  ///
  /// In en, this message translates to:
  /// **'Hidden Shared Pets'**
  String get hiddenSharedPets;

  /// No description provided for @help.
  ///
  /// In en, this message translates to:
  /// **'Help'**
  String get help;

  /// No description provided for @helpTitle.
  ///
  /// In en, this message translates to:
  /// **'Help & FAQ'**
  String get helpTitle;

  /// No description provided for @helpSubtitle.
  ///
  /// In en, this message translates to:
  /// **'Find answers to common questions about every feature in AgathaTrack.'**
  String get helpSubtitle;

  /// No description provided for @faqAccountTitle.
  ///
  /// In en, this message translates to:
  /// **'Account & Authentication'**
  String get faqAccountTitle;

  /// No description provided for @faqAccountQ1.
  ///
  /// In en, this message translates to:
  /// **'How do I create an account?'**
  String get faqAccountQ1;

  /// No description provided for @faqAccountA1.
  ///
  /// In en, this message translates to:
  /// **'Tap \"Sign Up\" on the landing page. Enter your email address, choose a password, and provide your first and last name. You will be logged in automatically after signing up.'**
  String get faqAccountA1;

  /// No description provided for @faqAccountQ2.
  ///
  /// In en, this message translates to:
  /// **'How do I log in?'**
  String get faqAccountQ2;

  /// No description provided for @faqAccountA2.
  ///
  /// In en, this message translates to:
  /// **'Tap \"Log In\" on the landing page and enter your email and password. Your session stays active until you log out.'**
  String get faqAccountA2;

  /// No description provided for @faqAccountQ3.
  ///
  /// In en, this message translates to:
  /// **'I forgot my password — how do I reset it?'**
  String get faqAccountQ3;

  /// No description provided for @faqAccountA3.
  ///
  /// In en, this message translates to:
  /// **'On the login screen, tap \"Forgot password?\". Enter the email address associated with your account and follow the instructions to set a new password.'**
  String get faqAccountA3;

  /// No description provided for @faqAccountQ4.
  ///
  /// In en, this message translates to:
  /// **'How do I update my profile?'**
  String get faqAccountQ4;

  /// No description provided for @faqAccountA4.
  ///
  /// In en, this message translates to:
  /// **'Open Account from the main menu, then tap My Details at the top of the page or under Profile. From there you can edit your name, bio, profile photo, and change your password.'**
  String get faqAccountA4;

  /// No description provided for @faqAccountQ5.
  ///
  /// In en, this message translates to:
  /// **'How do I log out?'**
  String get faqAccountQ5;

  /// No description provided for @faqAccountA5.
  ///
  /// In en, this message translates to:
  /// **'Open Account from the main menu, scroll to Actions, and tap Log out. You return to the landing page.'**
  String get faqAccountA5;

  /// No description provided for @faqPetProfileTitle.
  ///
  /// In en, this message translates to:
  /// **'Pet Profiles'**
  String get faqPetProfileTitle;

  /// No description provided for @faqPetProfileQ1.
  ///
  /// In en, this message translates to:
  /// **'How do I add a new pet?'**
  String get faqPetProfileQ1;

  /// No description provided for @faqPetProfileA1.
  ///
  /// In en, this message translates to:
  /// **'Tap the \"+\" button on the main pet list screen. Fill in your pet\'s name, species, breed, date of birth, and optional details like microchip number and photo. Each pet is assigned a unique colour for easy identification.'**
  String get faqPetProfileA1;

  /// No description provided for @faqPetProfileQ2.
  ///
  /// In en, this message translates to:
  /// **'How do I edit or delete a pet?'**
  String get faqPetProfileQ2;

  /// No description provided for @faqPetProfileA2.
  ///
  /// In en, this message translates to:
  /// **'Tap on the pet\'s card to open its detail page. Use the edit icon in the top-right to update information. To delete a pet, use the delete option — note that deleting a pet permanently removes all associated health entries, weight records, and other data.'**
  String get faqPetProfileA2;

  /// No description provided for @faqPetProfileQ3.
  ///
  /// In en, this message translates to:
  /// **'What does the identification reminder mean?'**
  String get faqPetProfileQ3;

  /// No description provided for @faqPetProfileA3.
  ///
  /// In en, this message translates to:
  /// **'If your pet does not have an ID (microchip or tag number) recorded, a species-specific reminder will appear on the pet\'s card. You can dismiss this reminder or add the ID in the pet\'s edit form.'**
  String get faqPetProfileA3;

  /// No description provided for @faqPetProfileQ4.
  ///
  /// In en, this message translates to:
  /// **'How do I mark a pet as passed away?'**
  String get faqPetProfileQ4;

  /// No description provided for @faqPetProfileA4.
  ///
  /// In en, this message translates to:
  /// **'Open the pet\'s edit form and enable the \"Passed away\" option. This changes the pet\'s colour to white, adds a memorial overlay to the photo, and sends a notification. The pet remains in your list as a memorial.'**
  String get faqPetProfileA4;

  /// No description provided for @faqPetProfileQ5.
  ///
  /// In en, this message translates to:
  /// **'What is the pet colour system?'**
  String get faqPetProfileQ5;

  /// No description provided for @faqPetProfileA5.
  ///
  /// In en, this message translates to:
  /// **'Each pet is assigned a unique colour from a palette of 15 colours when created. This colour appears on cards, charts, and throughout the app to help you quickly identify each pet at a glance.'**
  String get faqPetProfileA5;

  /// No description provided for @faqPetProfileQ6.
  ///
  /// In en, this message translates to:
  /// **'How is my pet\'s age calculated?'**
  String get faqPetProfileQ6;

  /// No description provided for @faqPetProfileA6.
  ///
  /// In en, this message translates to:
  /// **'Age is automatically calculated from the date of birth you enter. It updates dynamically and is displayed on the pet\'s detail page and profile cards.'**
  String get faqPetProfileA6;

  /// No description provided for @faqHealthTitle.
  ///
  /// In en, this message translates to:
  /// **'Health Tracking'**
  String get faqHealthTitle;

  /// No description provided for @faqHealthQ1.
  ///
  /// In en, this message translates to:
  /// **'What types of health entries can I track?'**
  String get faqHealthQ1;

  /// No description provided for @faqHealthA1.
  ///
  /// In en, this message translates to:
  /// **'You can track medications, preventive treatments (vaccinations, deworming, flea/tick treatments), vet visits, and medical procedures. Each type has its own icon and colour in the dashboard.'**
  String get faqHealthA1;

  /// No description provided for @faqHealthQ2.
  ///
  /// In en, this message translates to:
  /// **'How do I add a health entry?'**
  String get faqHealthQ2;

  /// No description provided for @faqHealthA2.
  ///
  /// In en, this message translates to:
  /// **'Add care from the pet\'s profile page or open All actions from the Pet Care home. Fill in the care type, name, date, and optional details like frequency, notes, and photo attachments.'**
  String get faqHealthA2;

  /// No description provided for @faqHealthQ3.
  ///
  /// In en, this message translates to:
  /// **'What is the Health Dashboard?'**
  String get faqHealthQ3;

  /// No description provided for @faqHealthA3.
  ///
  /// In en, this message translates to:
  /// **'All actions is a single list of upcoming, due, and overdue care across your pets. Open it from the Pet Care home to review everything in one place, or focus on one pet from its profile.'**
  String get faqHealthA3;

  /// No description provided for @faqHealthQ4.
  ///
  /// In en, this message translates to:
  /// **'How do recurring health entries work?'**
  String get faqHealthQ4;

  /// No description provided for @faqHealthA4.
  ///
  /// In en, this message translates to:
  /// **'When creating a health entry, you can set a frequency (e.g., daily, weekly, monthly, yearly, or a custom number of days). The app will automatically schedule the next due date and notify you when it is due.'**
  String get faqHealthA4;

  /// No description provided for @faqHealthQ5.
  ///
  /// In en, this message translates to:
  /// **'What are Health Issues?'**
  String get faqHealthQ5;

  /// No description provided for @faqHealthA5.
  ///
  /// In en, this message translates to:
  /// **'Health Issues let you track ongoing medical conditions (e.g., allergies, chronic illness). Each issue can have a start date, optional end date, and can be linked to related health entries for a complete medical history.'**
  String get faqHealthA5;

  /// No description provided for @faqHealthQ6.
  ///
  /// In en, this message translates to:
  /// **'Can I attach photos to health entries?'**
  String get faqHealthQ6;

  /// No description provided for @faqHealthA6.
  ///
  /// In en, this message translates to:
  /// **'Yes. When creating or editing a health entry, you can attach a photo — for example, a picture of a prescription, lab results, or a wound. The photo is stored with the entry and visible on the detail view.'**
  String get faqHealthA6;

  /// No description provided for @faqWeightTitle.
  ///
  /// In en, this message translates to:
  /// **'Weight Tracking'**
  String get faqWeightTitle;

  /// No description provided for @faqWeightQ1.
  ///
  /// In en, this message translates to:
  /// **'How do I record my pet\'s weight?'**
  String get faqWeightQ1;

  /// No description provided for @faqWeightA1.
  ///
  /// In en, this message translates to:
  /// **'Open the pet\'s detail page and scroll to the Weight section. Tap the add button to enter a new weight reading. You can choose between kilograms (kg) and pounds (lb).'**
  String get faqWeightA1;

  /// No description provided for @faqWeightQ2.
  ///
  /// In en, this message translates to:
  /// **'How is weight data displayed?'**
  String get faqWeightQ2;

  /// No description provided for @faqWeightA2.
  ///
  /// In en, this message translates to:
  /// **'Weight history is shown as an interactive line chart on the pet\'s detail page. You can see trends over time and tap individual data points for details. The chart uses your pet\'s unique colour.'**
  String get faqWeightA2;

  /// No description provided for @faqWeightQ3.
  ///
  /// In en, this message translates to:
  /// **'Can I switch between kg and lb?'**
  String get faqWeightQ3;

  /// No description provided for @faqWeightA3.
  ///
  /// In en, this message translates to:
  /// **'Yes. Use the unit toggle on the weight section to switch between kilograms and pounds. The conversion is applied to all displayed values.'**
  String get faqWeightA3;

  /// No description provided for @faqVetTitle.
  ///
  /// In en, this message translates to:
  /// **'Veterinarian Management'**
  String get faqVetTitle;

  /// No description provided for @faqVetQ1.
  ///
  /// In en, this message translates to:
  /// **'How do I add a veterinarian?'**
  String get faqVetQ1;

  /// No description provided for @faqVetA1.
  ///
  /// In en, this message translates to:
  /// **'Open Account → People, or choose Vets from the Pet Care menu, then tap Add. Fill in the clinic name, vet name, phone number, email, address, and website.'**
  String get faqVetA1;

  /// No description provided for @faqVetQ2.
  ///
  /// In en, this message translates to:
  /// **'How do I link a vet to my pet?'**
  String get faqVetQ2;

  /// No description provided for @faqVetA2.
  ///
  /// In en, this message translates to:
  /// **'When editing a pet\'s profile, you can select a veterinarian from your saved list. This links the vet to the pet so their contact information is readily available on the pet\'s detail page.'**
  String get faqVetA2;

  /// No description provided for @faqVetQ3.
  ///
  /// In en, this message translates to:
  /// **'Can I edit or delete a vet?'**
  String get faqVetQ3;

  /// No description provided for @faqVetA3.
  ///
  /// In en, this message translates to:
  /// **'Yes. From the Veterinarians list, tap on a vet to view their details, then use the edit or delete options. Deleting a vet removes the link from any associated pets but does not delete the pets themselves.'**
  String get faqVetA3;

  /// No description provided for @faqSharingTitle.
  ///
  /// In en, this message translates to:
  /// **'Pet Sharing'**
  String get faqSharingTitle;

  /// No description provided for @faqSharingQ1.
  ///
  /// In en, this message translates to:
  /// **'How do I share a pet with someone?'**
  String get faqSharingQ1;

  /// No description provided for @faqSharingA1.
  ///
  /// In en, this message translates to:
  /// **'Open the pet\'s detail page, expand the Sharing section, and tap Share Link. Send the link to one person. Each link works for a single recipient — when they accept, the pet appears in their list immediately.'**
  String get faqSharingA1;

  /// No description provided for @faqSharingQ2.
  ///
  /// In en, this message translates to:
  /// **'What happens when someone accepts a share?'**
  String get faqSharingQ2;

  /// No description provided for @faqSharingA2.
  ///
  /// In en, this message translates to:
  /// **'The pet is added to their list right away with a \"shared\" badge. The owner is notified and can see who is following in the Sharing section.'**
  String get faqSharingA2;

  /// No description provided for @faqSharingQ3.
  ///
  /// In en, this message translates to:
  /// **'Can I hide a shared pet?'**
  String get faqSharingQ3;

  /// No description provided for @faqSharingA3.
  ///
  /// In en, this message translates to:
  /// **'Yes. From the pet\'s Sharing section, choose Hide from my pets. Hidden pets no longer appear in your pet list or care reminders. Ask the owner for a new share link if you want to follow the pet again.'**
  String get faqSharingA3;

  /// No description provided for @faqSharingQ4.
  ///
  /// In en, this message translates to:
  /// **'What is the difference between sharing and transferring?'**
  String get faqSharingQ4;

  /// No description provided for @faqSharingA4.
  ///
  /// In en, this message translates to:
  /// **'Sharing gives someone view access while you keep full control. Transfer ownership moves a pet you own to another person\'s account; you may keep shared access unless they remove you.'**
  String get faqSharingA4;

  /// No description provided for @faqOrgTitle.
  ///
  /// In en, this message translates to:
  /// **'Organisations'**
  String get faqOrgTitle;

  /// No description provided for @faqOrgQ1.
  ///
  /// In en, this message translates to:
  /// **'What are organisations for?'**
  String get faqOrgQ1;

  /// No description provided for @faqOrgA1.
  ///
  /// In en, this message translates to:
  /// **'Organisations let multiple people collaborate on pet care. They are ideal for vet clinics, shelters, charities, and foster networks. You can create Professional or Charity organisations.'**
  String get faqOrgA1;

  /// No description provided for @faqOrgQ2.
  ///
  /// In en, this message translates to:
  /// **'How do I create an organisation?'**
  String get faqOrgQ2;

  /// No description provided for @faqOrgA2.
  ///
  /// In en, this message translates to:
  /// **'Go to the Organisations page (accessible from the business icon in the top bar or from My Details). Tap \"Create\" and choose Professional or Charity, then fill in the name and details. You become the super user automatically.'**
  String get faqOrgA2;

  /// No description provided for @faqOrgQ3.
  ///
  /// In en, this message translates to:
  /// **'How do I invite people to my organisation?'**
  String get faqOrgQ3;

  /// No description provided for @faqOrgA3.
  ///
  /// In en, this message translates to:
  /// **'From the organisation\'s detail page, tap \"Add User\". Enter the person\'s email address and choose their role — either \"Member\" or \"Super User\". They will receive a pending invite they can accept or decline.'**
  String get faqOrgA3;

  /// No description provided for @faqOrgQ4.
  ///
  /// In en, this message translates to:
  /// **'What is the difference between a Member and a Super User?'**
  String get faqOrgQ4;

  /// No description provided for @faqOrgA4.
  ///
  /// In en, this message translates to:
  /// **'Members can view and manage pets within the organisation. Super Users have additional permissions: they can invite or remove members, edit organisation details, transfer pets, and manage archives.'**
  String get faqOrgA4;

  /// No description provided for @faqOrgQ5.
  ///
  /// In en, this message translates to:
  /// **'How do I archive or restore a pet in an organisation?'**
  String get faqOrgQ5;

  /// No description provided for @faqOrgA5.
  ///
  /// In en, this message translates to:
  /// **'Super Users can archive a pet from the organisation\'s pet list (e.g., after an adoption). Archived pets are hidden from the active list but preserved for record-keeping. They can be restored at any time from the Archived Pets section.'**
  String get faqOrgA5;

  /// No description provided for @faqFamilyEventsTitle.
  ///
  /// In en, this message translates to:
  /// **'Family Events'**
  String get faqFamilyEventsTitle;

  /// No description provided for @faqFamilyEventsQ1.
  ///
  /// In en, this message translates to:
  /// **'What are Family Events?'**
  String get faqFamilyEventsQ1;

  /// No description provided for @faqFamilyEventsA1.
  ///
  /// In en, this message translates to:
  /// **'Family Events are care assignments for organisation pets. They record who is responsible for a pet during a specific period — such as a foster stay or temporary care. Each event has an assigned member, date range, and optional notes.'**
  String get faqFamilyEventsA1;

  /// No description provided for @faqFamilyEventsQ2.
  ///
  /// In en, this message translates to:
  /// **'How do I create a Family Event?'**
  String get faqFamilyEventsQ2;

  /// No description provided for @faqFamilyEventsA2.
  ///
  /// In en, this message translates to:
  /// **'Open an organisation pet\'s detail page and scroll to the Family Events section. Tap the add button, choose the assigned member, set the from and optional to dates, and add any notes. All organisation members will be notified.'**
  String get faqFamilyEventsA2;

  /// No description provided for @faqFamilyEventsQ3.
  ///
  /// In en, this message translates to:
  /// **'Do Family Events appear in the Health Dashboard?'**
  String get faqFamilyEventsQ3;

  /// No description provided for @faqFamilyEventsA3.
  ///
  /// In en, this message translates to:
  /// **'Yes. Family Events have their own dedicated tab in the Health Dashboard. They also trigger reminder notifications when an event\'s end date is approaching, so all organisation members stay informed.'**
  String get faqFamilyEventsA3;

  /// No description provided for @faqNotificationsTitle.
  ///
  /// In en, this message translates to:
  /// **'Notifications'**
  String get faqNotificationsTitle;

  /// No description provided for @faqNotificationsQ1.
  ///
  /// In en, this message translates to:
  /// **'What notifications will I receive?'**
  String get faqNotificationsQ1;

  /// No description provided for @faqNotificationsA1.
  ///
  /// In en, this message translates to:
  /// **'Activity shows invites, access changes, and account security items. Care due and overdue work appears on the Care tab and its badge—not in the notification bell. Agatha suggestions appear under Suggestions when enabled.'**
  String get faqNotificationsA1;

  /// No description provided for @notificationDeviceSecurityIntro.
  ///
  /// In en, this message translates to:
  /// **'We now remember devices that sign in to your account. You will get a security notice when a new device signs in. This device was recorded quietly so existing members are not flooded with alerts.'**
  String get notificationDeviceSecurityIntro;

  /// No description provided for @notificationSettingsPushDeferredHelp.
  ///
  /// In en, this message translates to:
  /// **'Push to this phone or other devices is not available yet. In-app inbox and email toggles still apply.'**
  String get notificationSettingsPushDeferredHelp;

  /// No description provided for @faqNotificationsQ2.
  ///
  /// In en, this message translates to:
  /// **'How do I manage notification preferences?'**
  String get faqNotificationsQ2;

  /// No description provided for @faqNotificationsA2.
  ///
  /// In en, this message translates to:
  /// **'Open the full Notifications screen (when your layout shows a notifications icon in the app bar, tap it) and use the overflow menu. You can also open Notification settings from the Suggestions tab when suggestions are turned off.'**
  String get faqNotificationsA2;

  /// No description provided for @faqNotificationsQ3.
  ///
  /// In en, this message translates to:
  /// **'Can I mute notifications for a specific pet?'**
  String get faqNotificationsQ3;

  /// No description provided for @faqNotificationsA3.
  ///
  /// In en, this message translates to:
  /// **'Yes. Each pet has a mute option in its notification settings. Muted pets will not generate any health-related notifications until unmuted.'**
  String get faqNotificationsA3;

  /// No description provided for @faqNotificationsQ4.
  ///
  /// In en, this message translates to:
  /// **'Can I snooze a notification?'**
  String get faqNotificationsQ4;

  /// No description provided for @faqNotificationsA4.
  ///
  /// In en, this message translates to:
  /// **'Yes. You can snooze individual notifications to be reminded again after a chosen number of days. The snoozed reminder will reappear counting from today, not from the original due date.'**
  String get faqNotificationsA4;

  /// No description provided for @faqReportsTitle.
  ///
  /// In en, this message translates to:
  /// **'Reports'**
  String get faqReportsTitle;

  /// No description provided for @faqReportsQ1.
  ///
  /// In en, this message translates to:
  /// **'How do I generate a pet report?'**
  String get faqReportsQ1;

  /// No description provided for @faqReportsA1.
  ///
  /// In en, this message translates to:
  /// **'Open a pet\'s profile, open the menu (⋯), and choose Download pet report. Pick the sections you want — profile, weight, care history, health issues, notifications, and sharing. The app generates a PDF you can save.'**
  String get faqReportsA1;

  /// No description provided for @faqReportsQ2.
  ///
  /// In en, this message translates to:
  /// **'What information is included in a report?'**
  String get faqReportsQ2;

  /// No description provided for @faqReportsA2.
  ///
  /// In en, this message translates to:
  /// **'Reports can include pet profile details (name, breed, age, ID), a weight chart and history table, care entries by type, recorded health issues, recent notifications and alerts, and sharing access details. You choose which sections to include before generating.'**
  String get faqReportsA2;

  /// No description provided for @faqSubscriptionTitle.
  ///
  /// In en, this message translates to:
  /// **'Subscription'**
  String get faqSubscriptionTitle;

  /// No description provided for @faqSubscriptionQ1.
  ///
  /// In en, this message translates to:
  /// **'Is AgathaTrack free to use?'**
  String get faqSubscriptionQ1;

  /// No description provided for @faqSubscriptionA1.
  ///
  /// In en, this message translates to:
  /// **'AgathaTrack offers a free tier with core features. An optional premium subscription unlocks additional capabilities and removes limits. Visit the Subscription page from My Details to learn more.'**
  String get faqSubscriptionA1;

  /// No description provided for @faqSubscriptionQ2.
  ///
  /// In en, this message translates to:
  /// **'How do I subscribe?'**
  String get faqSubscriptionQ2;

  /// No description provided for @faqSubscriptionA2.
  ///
  /// In en, this message translates to:
  /// **'Go to My Details and tap \"Subscription\". Choose a plan and complete the purchase through your platform\'s payment system. Your subscription is managed securely through RevenueCat.'**
  String get faqSubscriptionA2;

  /// No description provided for @faqSubscriptionQ3.
  ///
  /// In en, this message translates to:
  /// **'How do I cancel my subscription?'**
  String get faqSubscriptionQ3;

  /// No description provided for @faqSubscriptionA3.
  ///
  /// In en, this message translates to:
  /// **'Subscriptions can be managed or cancelled through your device\'s app store settings (App Store or Google Play). Changes take effect at the end of the current billing period.'**
  String get faqSubscriptionA3;

  /// No description provided for @faqLanguageTitle.
  ///
  /// In en, this message translates to:
  /// **'Language & Accessibility'**
  String get faqLanguageTitle;

  /// No description provided for @faqLanguageQ1.
  ///
  /// In en, this message translates to:
  /// **'How do I change the app language?'**
  String get faqLanguageQ1;

  /// No description provided for @faqLanguageA1.
  ///
  /// In en, this message translates to:
  /// **'Go to My Details and use the language dropdown to switch between English and French. The change takes effect immediately across the entire app and is saved to your profile.'**
  String get faqLanguageA1;

  /// No description provided for @faqLanguageQ2.
  ///
  /// In en, this message translates to:
  /// **'Is the app accessible?'**
  String get faqLanguageQ2;

  /// No description provided for @faqLanguageA2.
  ///
  /// In en, this message translates to:
  /// **'Yes. AgathaTrack includes accessibility features throughout: semantic labels for screen readers, tooltips on all interactive elements, proper form field labelling, and keyboard navigation support.'**
  String get faqLanguageA2;

  /// No description provided for @consentBannerTitle.
  ///
  /// In en, this message translates to:
  /// **'Your Privacy Matters'**
  String get consentBannerTitle;

  /// No description provided for @consentBannerMessage.
  ///
  /// In en, this message translates to:
  /// **'We use essential cookies and services to make AgathaTrack work. We\'d also like to set optional cookies for analytics and marketing to improve your experience. You can manage your preferences at any time.'**
  String get consentBannerMessage;

  /// No description provided for @consentAcceptAll.
  ///
  /// In en, this message translates to:
  /// **'Accept All'**
  String get consentAcceptAll;

  /// No description provided for @consentManagePreferences.
  ///
  /// In en, this message translates to:
  /// **'Manage Preferences'**
  String get consentManagePreferences;

  /// No description provided for @consentRejectOptional.
  ///
  /// In en, this message translates to:
  /// **'Reject Optional'**
  String get consentRejectOptional;

  /// No description provided for @consentBannerSaving.
  ///
  /// In en, this message translates to:
  /// **'Saving your privacy choice'**
  String get consentBannerSaving;

  /// No description provided for @consentSettings.
  ///
  /// In en, this message translates to:
  /// **'Privacy Preferences'**
  String get consentSettings;

  /// No description provided for @consentPreferencesDescription.
  ///
  /// In en, this message translates to:
  /// **'Choose which types of data processing you consent to. Essential services are always active as they are required for the app to function.'**
  String get consentPreferencesDescription;

  /// No description provided for @consentEssential.
  ///
  /// In en, this message translates to:
  /// **'Essential'**
  String get consentEssential;

  /// No description provided for @consentEssentialDescription.
  ///
  /// In en, this message translates to:
  /// **'Required for authentication, data storage, and core app functionality. Cannot be disabled.'**
  String get consentEssentialDescription;

  /// No description provided for @consentAnalytics.
  ///
  /// In en, this message translates to:
  /// **'Analytics'**
  String get consentAnalytics;

  /// No description provided for @consentAnalyticsDescription.
  ///
  /// In en, this message translates to:
  /// **'Helps us understand how you use the app so we can improve it. No personal data is shared with third parties.'**
  String get consentAnalyticsDescription;

  /// No description provided for @consentMarketing.
  ///
  /// In en, this message translates to:
  /// **'Marketing'**
  String get consentMarketing;

  /// No description provided for @consentMarketingDescription.
  ///
  /// In en, this message translates to:
  /// **'Allows us to send you relevant updates and offers about AgathaTrack features and services.'**
  String get consentMarketingDescription;

  /// No description provided for @consentSavePreferences.
  ///
  /// In en, this message translates to:
  /// **'Save Preferences'**
  String get consentSavePreferences;

  /// No description provided for @consentPreferencesSaved.
  ///
  /// In en, this message translates to:
  /// **'Privacy preferences saved'**
  String get consentPreferencesSaved;

  /// No description provided for @consentPreferencesSaveFailed.
  ///
  /// In en, this message translates to:
  /// **'Could not save your preferences. Try again.'**
  String get consentPreferencesSaveFailed;

  /// No description provided for @consentLastUpdated.
  ///
  /// In en, this message translates to:
  /// **'Last updated: {timestamp}'**
  String consentLastUpdated(String timestamp);

  /// No description provided for @aboutUs.
  ///
  /// In en, this message translates to:
  /// **'About Us'**
  String get aboutUs;

  /// No description provided for @aboutIntro.
  ///
  /// In en, this message translates to:
  /// **'AgathaTrack helps pet guardians and shelters keep their animals\' health organised. Track vet visits, medications, weight, and daily care — whether you manage one pet or coordinate across a whole team.'**
  String get aboutIntro;

  /// No description provided for @privacyPolicy.
  ///
  /// In en, this message translates to:
  /// **'Privacy Notice'**
  String get privacyPolicy;

  /// No description provided for @termsOfService.
  ///
  /// In en, this message translates to:
  /// **'Terms of Use'**
  String get termsOfService;

  /// No description provided for @legalInformation.
  ///
  /// In en, this message translates to:
  /// **'Legal information'**
  String get legalInformation;

  /// No description provided for @legalDocumentsIntro.
  ///
  /// In en, this message translates to:
  /// **'Review our legal documents for information about how AgathaTrack operates, how we handle personal data, and your rights.'**
  String get legalDocumentsIntro;

  /// No description provided for @legalNotice.
  ///
  /// In en, this message translates to:
  /// **'Legal Notice'**
  String get legalNotice;

  /// No description provided for @dataProcessingAddendum.
  ///
  /// In en, this message translates to:
  /// **'Data Processing Addendum'**
  String get dataProcessingAddendum;

  /// No description provided for @viewAllLegalDocuments.
  ///
  /// In en, this message translates to:
  /// **'View all legal documents'**
  String get viewAllLegalDocuments;

  /// No description provided for @legalDocumentLoadError.
  ///
  /// In en, this message translates to:
  /// **'Unable to load this legal document. Please try again later.'**
  String get legalDocumentLoadError;

  /// No description provided for @appAboutVersionLine.
  ///
  /// In en, this message translates to:
  /// **'Version {version} ({build})'**
  String appAboutVersionLine(String version, String build);

  /// No description provided for @appVersionUnavailable.
  ///
  /// In en, this message translates to:
  /// **'Version unavailable'**
  String get appVersionUnavailable;

  /// No description provided for @version.
  ///
  /// In en, this message translates to:
  /// **'Version'**
  String get version;

  /// No description provided for @ppDataController.
  ///
  /// In en, this message translates to:
  /// **'Data Controller'**
  String get ppDataController;

  /// No description provided for @ppDataControllerDesc.
  ///
  /// In en, this message translates to:
  /// **'The data controller is responsible for processing your personal data in accordance with Regulation (EU) 2016/679 (General Data Protection Regulation, \"GDPR\"). Contact us for data controller details.'**
  String get ppDataControllerDesc;

  /// No description provided for @ppScope.
  ///
  /// In en, this message translates to:
  /// **'Scope'**
  String get ppScope;

  /// No description provided for @ppScopeDesc.
  ///
  /// In en, this message translates to:
  /// **'This Privacy Policy applies to the Agatha Track application, a pet management platform available as a web application, and describes how we collect, use, store, and protect your personal data.'**
  String get ppScopeDesc;

  /// No description provided for @ppDataCollected.
  ///
  /// In en, this message translates to:
  /// **'Data We Collect'**
  String get ppDataCollected;

  /// No description provided for @ppDataCollectedDesc.
  ///
  /// In en, this message translates to:
  /// **'We collect the following categories of data:\n\n• Account Data: email address, password (hashed), first name, last name, display name, category, bio, profile photo, locale preference.\n• Pet Data: pet name, species, breed, date of birth, sex, chip/microchip ID, insurance information, pet photo, passed-away status.\n• Health Tracking Data: health entries (medications, preventives, vet visits), photos/attachments, health issues, administration history.\n• Weight Tracking Data: weight entries (value, date, unit).\n• Veterinarian Contact Data: vet name, clinic, phone, email, address.\n• Organisation Data: organisation name, type, description, membership, roles, family events.\n• Sharing Data: pet access records, share links, pending invitations.\n• Notification Data: in-app notifications, notification preferences.\n• Technical Data: JWT authentication tokens, local preferences.'**
  String get ppDataCollectedDesc;

  /// No description provided for @ppLegalBasis.
  ///
  /// In en, this message translates to:
  /// **'Legal Basis for Processing'**
  String get ppLegalBasis;

  /// No description provided for @ppLegalBasisDesc.
  ///
  /// In en, this message translates to:
  /// **'We process your personal data on the following legal bases under GDPR Article 6:\n\n• Consent (Art. 6(1)(a)): For optional data such as profile photos, pet photos, and bio text.\n• Contractual Necessity (Art. 6(1)(b)): For data required to provide the core service.\n• Legitimate Interest (Art. 6(1)(f)): For security measures and service improvement.\n• Legal Obligation (Art. 6(1)(c)): Where required by applicable law.'**
  String get ppLegalBasisDesc;

  /// No description provided for @ppHowWeUse.
  ///
  /// In en, this message translates to:
  /// **'How We Use Your Data'**
  String get ppHowWeUse;

  /// No description provided for @ppHowWeUseDesc.
  ///
  /// In en, this message translates to:
  /// **'We use your personal data to:\n\n• Provide the Service: manage your account, pet profiles, health records, and all related features.\n• Generate Reports: create PDF pet reports.\n• Send Notifications: deliver in-app reminders and alerts.\n• Manage Subscriptions: process subscription entitlements via RevenueCat.\n• Ensure Security: authenticate users, prevent fraud, and maintain service integrity.'**
  String get ppHowWeUseDesc;

  /// No description provided for @ppDataSharing.
  ///
  /// In en, this message translates to:
  /// **'Data Sharing and Sub-Processors'**
  String get ppDataSharing;

  /// No description provided for @ppDataSharingDesc.
  ///
  /// In en, this message translates to:
  /// **'We use RevenueCat for subscription management (User ID, subscription status). We do not sell, rent, or trade your personal data to third parties. We may disclose your data if required by law.'**
  String get ppDataSharingDesc;

  /// No description provided for @ppInternationalTransfers.
  ///
  /// In en, this message translates to:
  /// **'International Data Transfers'**
  String get ppInternationalTransfers;

  /// No description provided for @ppInternationalTransfersDesc.
  ///
  /// In en, this message translates to:
  /// **'Where data is transferred outside the European Economic Area (EEA), we ensure adequate safeguards are in place, including EU Standard Contractual Clauses (SCCs) and adequacy decisions by the European Commission.'**
  String get ppInternationalTransfersDesc;

  /// No description provided for @ppDataRetention.
  ///
  /// In en, this message translates to:
  /// **'Data Retention'**
  String get ppDataRetention;

  /// No description provided for @ppDataRetentionDesc.
  ///
  /// In en, this message translates to:
  /// **'Account data is retained for the duration of your account plus 30 days after deletion. Pet profiles, health entries, weight entries, and vet contacts are kept until individually deleted or account deletion. Notifications are auto-purged after 90 days. When you delete your account, all associated data is permanently removed within 30 days.'**
  String get ppDataRetentionDesc;

  /// No description provided for @ppYourRights.
  ///
  /// In en, this message translates to:
  /// **'Your Rights (GDPR Art. 15–22)'**
  String get ppYourRights;

  /// No description provided for @ppYourRightsDesc.
  ///
  /// In en, this message translates to:
  /// **'Under the GDPR, you have the right to:\n\n• Access your personal data (Art. 15)\n• Rectify inaccurate data (Art. 16)\n• Erase your data — \"Right to Be Forgotten\" (Art. 17)\n• Restrict processing (Art. 18)\n• Data portability in machine-readable format (Art. 20)\n• Object to processing (Art. 21)\n• Withdraw consent at any time (Art. 7(3))\n• Lodge a complaint with your local Data Protection Authority (Art. 77)\n\nYou can exercise these rights through the App\'s My Details screen or by contacting us directly. We will respond within 30 days.'**
  String get ppYourRightsDesc;

  /// No description provided for @ppCookies.
  ///
  /// In en, this message translates to:
  /// **'Cookies and Local Storage'**
  String get ppCookies;

  /// No description provided for @ppCookiesDesc.
  ///
  /// In en, this message translates to:
  /// **'The App uses local storage (SharedPreferences) to store authentication tokens, locale preferences, consent state, and local cache data. We do not use third-party tracking cookies.'**
  String get ppCookiesDesc;

  /// No description provided for @ppChildrensData.
  ///
  /// In en, this message translates to:
  /// **'Children\'s Data'**
  String get ppChildrensData;

  /// No description provided for @ppChildrensDataDesc.
  ///
  /// In en, this message translates to:
  /// **'The App is not directed at children under the age of 16. We do not knowingly collect personal data from children under 16 (GDPR Art. 8).'**
  String get ppChildrensDataDesc;

  /// No description provided for @ppSecurity.
  ///
  /// In en, this message translates to:
  /// **'Data Security'**
  String get ppSecurity;

  /// No description provided for @ppSecurityDesc.
  ///
  /// In en, this message translates to:
  /// **'We implement appropriate technical and organisational measures to protect your data, including encryption in transit (TLS/HTTPS), password hashing (bcrypt), JWT-based authentication, role-based access control, and parameterised database queries.'**
  String get ppSecurityDesc;

  /// No description provided for @ppChanges.
  ///
  /// In en, this message translates to:
  /// **'Changes to This Policy'**
  String get ppChanges;

  /// No description provided for @ppChangesDesc.
  ///
  /// In en, this message translates to:
  /// **'We may update this Privacy Policy from time to time. We will notify you of material changes via in-app notification or by updating the last updated date.'**
  String get ppChangesDesc;

  /// No description provided for @ppContact.
  ///
  /// In en, this message translates to:
  /// **'Contact Us'**
  String get ppContact;

  /// No description provided for @ppContactDesc.
  ///
  /// In en, this message translates to:
  /// **'For any questions, requests, or concerns about this Privacy Policy or our data processing practices, please contact us through the App or via email.'**
  String get ppContactDesc;

  /// No description provided for @tosAcceptance.
  ///
  /// In en, this message translates to:
  /// **'Introduction and Acceptance'**
  String get tosAcceptance;

  /// No description provided for @tosAcceptanceDesc.
  ///
  /// In en, this message translates to:
  /// **'These Terms of Service govern your access to and use of the Agatha Track application. By creating an account or using the App, you agree to be bound by these Terms. If you do not agree, you must not use the App.'**
  String get tosAcceptanceDesc;

  /// No description provided for @tosEligibility.
  ///
  /// In en, this message translates to:
  /// **'Eligibility'**
  String get tosEligibility;

  /// No description provided for @tosEligibilityDesc.
  ///
  /// In en, this message translates to:
  /// **'You must be at least 16 years of age to use the App, in accordance with GDPR Article 8. By creating an account, you represent that you meet the age requirement and have the legal capacity to enter into these Terms.'**
  String get tosEligibilityDesc;

  /// No description provided for @tosAccountSecurity.
  ///
  /// In en, this message translates to:
  /// **'Account Registration and Security'**
  String get tosAccountSecurity;

  /// No description provided for @tosAccountSecurityDesc.
  ///
  /// In en, this message translates to:
  /// **'To use the App, you must register with a valid email address and password. You are responsible for maintaining the confidentiality of your login credentials and all activities that occur under your account.'**
  String get tosAccountSecurityDesc;

  /// No description provided for @tosServiceDescription.
  ///
  /// In en, this message translates to:
  /// **'Description of Service'**
  String get tosServiceDescription;

  /// No description provided for @tosServiceDescriptionDesc.
  ///
  /// In en, this message translates to:
  /// **'The App provides pet profile management, health tracking, weight tracking, veterinarian contacts, organisation management, pet sharing, family events, pet reports, notifications, and subscription management.'**
  String get tosServiceDescriptionDesc;

  /// No description provided for @tosUserContent.
  ///
  /// In en, this message translates to:
  /// **'User Content and Responsibilities'**
  String get tosUserContent;

  /// No description provided for @tosUserContentDesc.
  ///
  /// In en, this message translates to:
  /// **'You retain ownership of all content you upload. By uploading content, you grant us a limited licence to store, process, and display it solely for providing the Service. You agree not to upload unlawful, harmful, or infringing content. The App is not a substitute for professional veterinary advice.'**
  String get tosUserContentDesc;

  /// No description provided for @tosProhibitedUses.
  ///
  /// In en, this message translates to:
  /// **'Prohibited Uses'**
  String get tosProhibitedUses;

  /// No description provided for @tosProhibitedUsesDesc.
  ///
  /// In en, this message translates to:
  /// **'You agree not to use the App for any illegal purpose, attempt to gain unauthorised access, interfere with the App\'s infrastructure, use automated tools without consent, reverse engineer any part of the App, or share, sell, or transfer your account without our consent.'**
  String get tosProhibitedUsesDesc;

  /// No description provided for @tosSubscriptions.
  ///
  /// In en, this message translates to:
  /// **'Subscriptions and Payments'**
  String get tosSubscriptions;

  /// No description provided for @tosSubscriptionsDesc.
  ///
  /// In en, this message translates to:
  /// **'Certain features require a paid subscription managed through RevenueCat. Subscriptions auto-renew unless cancelled before the end of the current billing period. Refunds are governed by the applicable app store\'s policies.'**
  String get tosSubscriptionsDesc;

  /// No description provided for @tosIntellectualProperty.
  ///
  /// In en, this message translates to:
  /// **'Intellectual Property'**
  String get tosIntellectualProperty;

  /// No description provided for @tosIntellectualPropertyDesc.
  ///
  /// In en, this message translates to:
  /// **'The App, including its design, code, graphics, logos, and documentation, is protected by copyright, trademark, and other intellectual property laws. We grant you a limited, non-exclusive, non-transferable, revocable licence to use the App in accordance with these Terms.'**
  String get tosIntellectualPropertyDesc;

  /// No description provided for @tosLiability.
  ///
  /// In en, this message translates to:
  /// **'Limitation of Liability'**
  String get tosLiability;

  /// No description provided for @tosLiabilityDesc.
  ///
  /// In en, this message translates to:
  /// **'The App is provided \"as is\" without warranties. We shall not be liable for indirect, incidental, special, or consequential damages. Our total aggregate liability shall not exceed the amount paid by you in the twelve months preceding the claim. For EU consumers, nothing limits our liability for death, personal injury, fraud, or non-conformity under Directive (EU) 2019/770.'**
  String get tosLiabilityDesc;

  /// No description provided for @tosTermination.
  ///
  /// In en, this message translates to:
  /// **'Termination'**
  String get tosTermination;

  /// No description provided for @tosTerminationDesc.
  ///
  /// In en, this message translates to:
  /// **'You may terminate your account at any time using the Delete Account feature. We may suspend or terminate your access if you breach these Terms or if required by law. Before terminating, you may export your data using the Export My Data feature (GDPR Art. 20).'**
  String get tosTerminationDesc;

  /// No description provided for @tosGoverningLaw.
  ///
  /// In en, this message translates to:
  /// **'Governing Law and Dispute Resolution'**
  String get tosGoverningLaw;

  /// No description provided for @tosGoverningLawDesc.
  ///
  /// In en, this message translates to:
  /// **'These Terms are governed by applicable European Union and national law. For EU consumers, you benefit from mandatory consumer protection laws of your country of residence. You may use the European Commission\'s Online Dispute Resolution (ODR) platform to resolve disputes online.'**
  String get tosGoverningLawDesc;

  /// No description provided for @tosContact.
  ///
  /// In en, this message translates to:
  /// **'Contact Information'**
  String get tosContact;

  /// No description provided for @tosContactDesc.
  ///
  /// In en, this message translates to:
  /// **'For questions about these Terms, please contact us through the App or via email.'**
  String get tosContactDesc;

  /// No description provided for @exportMyData.
  ///
  /// In en, this message translates to:
  /// **'Export My Data'**
  String get exportMyData;

  /// No description provided for @exportMyDataSubtitle.
  ///
  /// In en, this message translates to:
  /// **'Download all your data as a JSON file'**
  String get exportMyDataSubtitle;

  /// No description provided for @dataExported.
  ///
  /// In en, this message translates to:
  /// **'Your data has been exported'**
  String get dataExported;

  /// No description provided for @dataExportUnavailable.
  ///
  /// In en, this message translates to:
  /// **'This device cannot save an export file. Use the web app to download your data.'**
  String get dataExportUnavailable;

  /// No description provided for @dataExportCancelled.
  ///
  /// In en, this message translates to:
  /// **'Export cancelled. Your data was not saved.'**
  String get dataExportCancelled;

  /// No description provided for @dataExportFailed.
  ///
  /// In en, this message translates to:
  /// **'Could not export your data. Try again.'**
  String get dataExportFailed;

  /// No description provided for @consentPreferences.
  ///
  /// In en, this message translates to:
  /// **'Privacy Preferences'**
  String get consentPreferences;

  /// No description provided for @consentReset.
  ///
  /// In en, this message translates to:
  /// **'Consent preferences reset. The consent banner will appear on next launch.'**
  String get consentReset;

  /// No description provided for @deleteAccount.
  ///
  /// In en, this message translates to:
  /// **'Delete Account'**
  String get deleteAccount;

  /// No description provided for @deleteAccountSubtitle.
  ///
  /// In en, this message translates to:
  /// **'Permanently delete your account and all data'**
  String get deleteAccountSubtitle;

  /// No description provided for @deleteAccountWarning.
  ///
  /// In en, this message translates to:
  /// **'This action is irreversible. All your pets, health entries, weight records, notifications, and organisation memberships will be permanently deleted. Enter your password to confirm.'**
  String get deleteAccountWarning;

  /// No description provided for @accountDeletionLandingMessage.
  ///
  /// In en, this message translates to:
  /// **'Your account has been deleted. Remaining files and analytics data are still being removed.'**
  String get accountDeletionLandingMessage;

  /// No description provided for @error.
  ///
  /// In en, this message translates to:
  /// **'Error'**
  String get error;

  /// No description provided for @maxPhotosReached.
  ///
  /// In en, this message translates to:
  /// **'Maximum 4 documents per event'**
  String get maxPhotosReached;

  /// No description provided for @maxHealthIssueDocumentsReached.
  ///
  /// In en, this message translates to:
  /// **'Maximum 4 documents per health issue'**
  String get maxHealthIssueDocumentsReached;

  /// No description provided for @documentsLoadFailed.
  ///
  /// In en, this message translates to:
  /// **'Couldn\'t load documents. Try again.'**
  String get documentsLoadFailed;

  /// No description provided for @documentAddFailed.
  ///
  /// In en, this message translates to:
  /// **'Couldn\'t add document. Try again.'**
  String get documentAddFailed;

  /// No description provided for @documentDeleteFailed.
  ///
  /// In en, this message translates to:
  /// **'Couldn\'t remove document. Try again.'**
  String get documentDeleteFailed;

  /// No description provided for @healthIssuesLoadFailed.
  ///
  /// In en, this message translates to:
  /// **'Couldn\'t load health issues. Try again.'**
  String get healthIssuesLoadFailed;

  /// No description provided for @healthIssuesEmptyTitle.
  ///
  /// In en, this message translates to:
  /// **'No health issues yet'**
  String get healthIssuesEmptyTitle;

  /// No description provided for @healthIssuesEmptyBody.
  ///
  /// In en, this message translates to:
  /// **'Record allergies, injuries, or ongoing conditions so care stays linked to the right context.'**
  String get healthIssuesEmptyBody;

  /// No description provided for @linkedEventsLoadFailed.
  ///
  /// In en, this message translates to:
  /// **'Couldn\'t load linked events. Try again.'**
  String get linkedEventsLoadFailed;

  /// No description provided for @failedToLoadPhotos.
  ///
  /// In en, this message translates to:
  /// **'Failed to load documents: {error}'**
  String failedToLoadPhotos(String error);

  /// No description provided for @failedToAddPhoto.
  ///
  /// In en, this message translates to:
  /// **'Failed to add document: {error}'**
  String failedToAddPhoto(String error);

  /// No description provided for @failedToUploadPhotoNamed.
  ///
  /// In en, this message translates to:
  /// **'Failed to upload document \"{name}\": {error}'**
  String failedToUploadPhotoNamed(String name, String error);

  /// No description provided for @deletePhotoTitle.
  ///
  /// In en, this message translates to:
  /// **'Delete Document'**
  String get deletePhotoTitle;

  /// No description provided for @deletePhotoConfirm.
  ///
  /// In en, this message translates to:
  /// **'Remove this document? This cannot be undone.'**
  String get deletePhotoConfirm;

  /// No description provided for @failedToDeletePhoto.
  ///
  /// In en, this message translates to:
  /// **'Failed to delete document: {error}'**
  String failedToDeletePhoto(String error);

  /// No description provided for @failedToLoadEntry.
  ///
  /// In en, this message translates to:
  /// **'Failed to load entry: {error}'**
  String failedToLoadEntry(String error);

  /// No description provided for @createHealthIssuesHint.
  ///
  /// In en, this message translates to:
  /// **'Open Health issues on the pet profile to add one'**
  String get createHealthIssuesHint;

  /// No description provided for @noPetsFoundAddFirst.
  ///
  /// In en, this message translates to:
  /// **'No pets found. Please add a pet first.'**
  String get noPetsFoundAddFirst;

  /// No description provided for @entryNameHint.
  ///
  /// In en, this message translates to:
  /// **'e.g., Heartgard, Annual Checkup'**
  String get entryNameHint;

  /// No description provided for @dosageHint.
  ///
  /// In en, this message translates to:
  /// **'e.g., 1 tablet, 0.5ml'**
  String get dosageHint;

  /// No description provided for @period.
  ///
  /// In en, this message translates to:
  /// **'Period'**
  String get period;

  /// No description provided for @repeatEndsBy.
  ///
  /// In en, this message translates to:
  /// **'Repeat ends by'**
  String get repeatEndsBy;

  /// No description provided for @scheduleAtSpecificTimes.
  ///
  /// In en, this message translates to:
  /// **'Schedule at specific times'**
  String get scheduleAtSpecificTimes;

  /// No description provided for @scheduleAtSpecificTimesHint.
  ///
  /// In en, this message translates to:
  /// **'When off, care is tracked as all-day events.'**
  String get scheduleAtSpecificTimesHint;

  /// No description provided for @addAnotherScheduleTime.
  ///
  /// In en, this message translates to:
  /// **'Add another time per day'**
  String get addAnotherScheduleTime;

  /// No description provided for @removeScheduleTime.
  ///
  /// In en, this message translates to:
  /// **'Remove time'**
  String get removeScheduleTime;

  /// No description provided for @never.
  ///
  /// In en, this message translates to:
  /// **'Never'**
  String get never;

  /// No description provided for @pickADate.
  ///
  /// In en, this message translates to:
  /// **'Pick a date'**
  String get pickADate;

  /// No description provided for @notesHint.
  ///
  /// In en, this message translates to:
  /// **'Additional information...'**
  String get notesHint;

  /// No description provided for @addEntryForPets.
  ///
  /// In en, this message translates to:
  /// **'Add Entry for {count} Pets'**
  String addEntryForPets(int count);

  /// No description provided for @administrationHistory.
  ///
  /// In en, this message translates to:
  /// **'Administration History'**
  String get administrationHistory;

  /// No description provided for @selectAtLeastOnePet.
  ///
  /// In en, this message translates to:
  /// **'Please select at least one pet'**
  String get selectAtLeastOnePet;

  /// No description provided for @markAsCompletedTitle.
  ///
  /// In en, this message translates to:
  /// **'Mark as Completed?'**
  String get markAsCompletedTitle;

  /// No description provided for @markCompletedPast.
  ///
  /// In en, this message translates to:
  /// **'This event is in the past. Would you like to mark it as completed?'**
  String get markCompletedPast;

  /// No description provided for @markCompletedToday.
  ///
  /// In en, this message translates to:
  /// **'This event is today. Would you like to mark it as completed?'**
  String get markCompletedToday;

  /// No description provided for @keepActive.
  ///
  /// In en, this message translates to:
  /// **'Keep Active'**
  String get keepActive;

  /// No description provided for @markCompletedAction.
  ///
  /// In en, this message translates to:
  /// **'Mark Completed'**
  String get markCompletedAction;

  /// No description provided for @entriesCreated.
  ///
  /// In en, this message translates to:
  /// **'{count} entries created'**
  String entriesCreated(int count);

  /// No description provided for @noHistoryYet.
  ///
  /// In en, this message translates to:
  /// **'No history yet.'**
  String get noHistoryYet;

  /// No description provided for @viewEntryTitle.
  ///
  /// In en, this message translates to:
  /// **'View {name}'**
  String viewEntryTitle(String name);

  /// No description provided for @seeHistory.
  ///
  /// In en, this message translates to:
  /// **'See history'**
  String get seeHistory;

  /// No description provided for @closeEventAction.
  ///
  /// In en, this message translates to:
  /// **'Close event'**
  String get closeEventAction;

  /// No description provided for @closeEventConfirmTitle.
  ///
  /// In en, this message translates to:
  /// **'Close event?'**
  String get closeEventConfirmTitle;

  /// No description provided for @closeEventConfirmMessage.
  ///
  /// In en, this message translates to:
  /// **'Closing this event will also close all scheduled dates. They will no longer appear in your care lists.'**
  String get closeEventConfirmMessage;

  /// No description provided for @closeEventConfirmMessageWithCount.
  ///
  /// In en, this message translates to:
  /// **'Closing this event will also close {count} open date(s). They will no longer appear in your care lists.'**
  String closeEventConfirmMessageWithCount(int count);

  /// No description provided for @reopenEventAction.
  ///
  /// In en, this message translates to:
  /// **'Reopen event'**
  String get reopenEventAction;

  /// No description provided for @eventStatusClosed.
  ///
  /// In en, this message translates to:
  /// **'Closed'**
  String get eventStatusClosed;

  /// No description provided for @relatesToHealthIssue.
  ///
  /// In en, this message translates to:
  /// **'Relates to health issue'**
  String get relatesToHealthIssue;

  /// No description provided for @pastIterations.
  ///
  /// In en, this message translates to:
  /// **'Past dates'**
  String get pastIterations;

  /// No description provided for @skipOccurrence.
  ///
  /// In en, this message translates to:
  /// **'Skip'**
  String get skipOccurrence;

  /// No description provided for @unmarkDone.
  ///
  /// In en, this message translates to:
  /// **'Unmark done'**
  String get unmarkDone;

  /// No description provided for @remindedDaysBefore.
  ///
  /// In en, this message translates to:
  /// **'You will be reminded {count} {dayLabel} before'**
  String remindedDaysBefore(int count, String dayLabel);

  /// No description provided for @recurrenceRepeatsEveryUntil.
  ///
  /// In en, this message translates to:
  /// **'Repeats every {interval} {period} until {date}'**
  String recurrenceRepeatsEveryUntil(int interval, String period, String date);

  /// No description provided for @occurrenceSkipped.
  ///
  /// In en, this message translates to:
  /// **'Skipped'**
  String get occurrenceSkipped;

  /// No description provided for @entryNotFound.
  ///
  /// In en, this message translates to:
  /// **'Entry not found'**
  String get entryNotFound;

  /// No description provided for @nextOccurrence.
  ///
  /// In en, this message translates to:
  /// **'Next due date'**
  String get nextOccurrence;

  /// No description provided for @careItemDatesTitle.
  ///
  /// In en, this message translates to:
  /// **'Dates'**
  String get careItemDatesTitle;

  /// No description provided for @careItemNeedsAttentionTitle.
  ///
  /// In en, this message translates to:
  /// **'Needs attention'**
  String get careItemNeedsAttentionTitle;

  /// No description provided for @careItemScheduleTitle.
  ///
  /// In en, this message translates to:
  /// **'Schedule'**
  String get careItemScheduleTitle;

  /// No description provided for @careItemAbsenceTitle.
  ///
  /// In en, this message translates to:
  /// **'Absence'**
  String get careItemAbsenceTitle;

  /// No description provided for @careItemAbsenceNothingDue.
  ///
  /// In en, this message translates to:
  /// **'Away {dateRange} · nothing due while you\'re away'**
  String careItemAbsenceNothingDue(String dateRange);

  /// No description provided for @careItemAbsenceNotReviewed.
  ///
  /// In en, this message translates to:
  /// **'Not reviewed yet'**
  String get careItemAbsenceNotReviewed;

  /// No description provided for @careItemAbsenceNeedsReview.
  ///
  /// In en, this message translates to:
  /// **'Needs review'**
  String get careItemAbsenceNeedsReview;

  /// No description provided for @careItemAbsenceResolved.
  ///
  /// In en, this message translates to:
  /// **'Plan recorded for this trip'**
  String get careItemAbsenceResolved;

  /// No description provided for @careItemAbsenceKeepDate.
  ///
  /// In en, this message translates to:
  /// **'Keep the date'**
  String get careItemAbsenceKeepDate;

  /// No description provided for @careItemAbsenceKeepWithCarer.
  ///
  /// In en, this message translates to:
  /// **'Keep with {carer}'**
  String careItemAbsenceKeepWithCarer(String carer);

  /// No description provided for @careItemAbsenceKeepDuringAbsence.
  ///
  /// In en, this message translates to:
  /// **'Keep during absence'**
  String get careItemAbsenceKeepDuringAbsence;

  /// No description provided for @careItemAbsenceReviewDateAction.
  ///
  /// In en, this message translates to:
  /// **'Review date'**
  String get careItemAbsenceReviewDateAction;

  /// No description provided for @careItemAbsenceNotReviewedOnDate.
  ///
  /// In en, this message translates to:
  /// **'Due {date}, while you\'re away · {dateRange}'**
  String careItemAbsenceNotReviewedOnDate(String date, String dateRange);

  /// No description provided for @careItemOccurrenceDuringAbsence.
  ///
  /// In en, this message translates to:
  /// **'Due {date} during your absence'**
  String careItemOccurrenceDuringAbsence(String date);

  /// No description provided for @careItemAbsenceNothingNeeded.
  ///
  /// In en, this message translates to:
  /// **'Nothing needed'**
  String get careItemAbsenceNothingNeeded;

  /// No description provided for @careItemAbsenceSaveResolution.
  ///
  /// In en, this message translates to:
  /// **'Save'**
  String get careItemAbsenceSaveResolution;

  /// No description provided for @careItemOccurrenceReviewTitle.
  ///
  /// In en, this message translates to:
  /// **'Review date'**
  String get careItemOccurrenceReviewTitle;

  /// No description provided for @careItemAbsenceReviewDate.
  ///
  /// In en, this message translates to:
  /// **'Due {date}'**
  String careItemAbsenceReviewDate(String date);

  /// No description provided for @careItemScreenTitle.
  ///
  /// In en, this message translates to:
  /// **'Care details'**
  String get careItemScreenTitle;

  /// No description provided for @careItemStatusFinished.
  ///
  /// In en, this message translates to:
  /// **'Finished'**
  String get careItemStatusFinished;

  /// No description provided for @careItemDetailsTitle.
  ///
  /// In en, this message translates to:
  /// **'Details'**
  String get careItemDetailsTitle;

  /// No description provided for @careItemDetailsIdentity.
  ///
  /// In en, this message translates to:
  /// **'Details of {category}: {name}'**
  String careItemDetailsIdentity(String category, String name);

  /// No description provided for @careItemDocumentsTitle.
  ///
  /// In en, this message translates to:
  /// **'Documents'**
  String get careItemDocumentsTitle;

  /// No description provided for @careItemHistoryTitle.
  ///
  /// In en, this message translates to:
  /// **'History'**
  String get careItemHistoryTitle;

  /// No description provided for @historyPillA11yDone.
  ///
  /// In en, this message translates to:
  /// **'Due {due}, done {close}'**
  String historyPillA11yDone(String due, String close);

  /// No description provided for @historyPillA11yDoneWithWeight.
  ///
  /// In en, this message translates to:
  /// **'Due {due}, done {close}, {weight}'**
  String historyPillA11yDoneWithWeight(String due, String close, String weight);

  /// No description provided for @historyPillA11ySkipped.
  ///
  /// In en, this message translates to:
  /// **'Due {due}, skipped {close}'**
  String historyPillA11ySkipped(String due, String close);

  /// No description provided for @historyPillA11yNotRecorded.
  ///
  /// In en, this message translates to:
  /// **'Due {due}, not recorded'**
  String historyPillA11yNotRecorded(String due);

  /// No description provided for @careItemEditSchedule.
  ///
  /// In en, this message translates to:
  /// **'Edit schedule'**
  String get careItemEditSchedule;

  /// No description provided for @careItemMenuTooltip.
  ///
  /// In en, this message translates to:
  /// **'Care item actions'**
  String get careItemMenuTooltip;

  /// No description provided for @careItemMenuPause.
  ///
  /// In en, this message translates to:
  /// **'Pause'**
  String get careItemMenuPause;

  /// No description provided for @careItemMenuResume.
  ///
  /// In en, this message translates to:
  /// **'Resume'**
  String get careItemMenuResume;

  /// No description provided for @careItemMenuArchive.
  ///
  /// In en, this message translates to:
  /// **'Archive'**
  String get careItemMenuArchive;

  /// No description provided for @careItemMenuRestore.
  ///
  /// In en, this message translates to:
  /// **'Restore'**
  String get careItemMenuRestore;

  /// No description provided for @careClosesNowTitle.
  ///
  /// In en, this message translates to:
  /// **'This closes the care now'**
  String get careClosesNowTitle;

  /// No description provided for @careClosesNowBody.
  ///
  /// In en, this message translates to:
  /// **'No upcoming dates will be left, so the care closes as soon as you save. It cannot be reopened.'**
  String get careClosesNowBody;

  /// No description provided for @careClosesNowConfirm.
  ///
  /// In en, this message translates to:
  /// **'Save and close care'**
  String get careClosesNowConfirm;

  /// No description provided for @careKeepEditing.
  ///
  /// In en, this message translates to:
  /// **'Keep editing'**
  String get careKeepEditing;

  /// No description provided for @careClosesOwnerOnly.
  ///
  /// In en, this message translates to:
  /// **'This would close the care now, and only the owner can do that. Choose another date, or ask the owner.'**
  String get careClosesOwnerOnly;

  /// No description provided for @careClosedAnnouncement.
  ///
  /// In en, this message translates to:
  /// **'Care closed'**
  String get careClosedAnnouncement;

  /// No description provided for @carePostponeAfterEnd.
  ///
  /// In en, this message translates to:
  /// **'This is after the care\'s end date, {date}.'**
  String carePostponeAfterEnd(String date);

  /// No description provided for @carePostponeAfterEndPaused.
  ///
  /// In en, this message translates to:
  /// **'This is after the care\'s end date, {date}. The care will stay paused until the owner changes the end date or closes it.'**
  String carePostponeAfterEndPaused(String date);

  /// No description provided for @careResumeHeldTitle.
  ///
  /// In en, this message translates to:
  /// **'Decide what happens next'**
  String get careResumeHeldTitle;

  /// No description provided for @careResumeHeldBody.
  ///
  /// In en, this message translates to:
  /// **'This care was due to start again on {date}, but its end date is {endDate}. Change the end date to keep it going, or close it.'**
  String careResumeHeldBody(String date, String endDate);

  /// No description provided for @careResumeHeldChangeEnd.
  ///
  /// In en, this message translates to:
  /// **'Change end date'**
  String get careResumeHeldChangeEnd;

  /// No description provided for @careItemPausedDecision.
  ///
  /// In en, this message translates to:
  /// **'Paused, waiting for your decision'**
  String get careItemPausedDecision;

  /// No description provided for @careCloseCareButton.
  ///
  /// In en, this message translates to:
  /// **'Close care'**
  String get careCloseCareButton;

  /// No description provided for @careCloseConfirmTitle.
  ///
  /// In en, this message translates to:
  /// **'Close care?'**
  String get careCloseConfirmTitle;

  /// No description provided for @careCloseConfirmNoReopen.
  ///
  /// In en, this message translates to:
  /// **'This care cannot be reopened.'**
  String get careCloseConfirmNoReopen;

  /// No description provided for @careCloseConfirmStartedDates.
  ///
  /// In en, this message translates to:
  /// **'{count, plural, one{1 date will be marked Not recorded.} other{{count} dates will be marked Not recorded.}}'**
  String careCloseConfirmStartedDates(int count);

  /// No description provided for @careCloseConfirmRecordFirst.
  ///
  /// In en, this message translates to:
  /// **'Record them first'**
  String get careCloseConfirmRecordFirst;

  /// No description provided for @careCloseConfirmAction.
  ///
  /// In en, this message translates to:
  /// **'Close care'**
  String get careCloseConfirmAction;

  /// No description provided for @careItemPausedStatus.
  ///
  /// In en, this message translates to:
  /// **'Paused'**
  String get careItemPausedStatus;

  /// No description provided for @careItemPausedSince.
  ///
  /// In en, this message translates to:
  /// **'Paused since {date}'**
  String careItemPausedSince(String date);

  /// No description provided for @careItemPausedUntil.
  ///
  /// In en, this message translates to:
  /// **'Paused until {date}'**
  String careItemPausedUntil(String date);

  /// No description provided for @carePostponeSheetTitle.
  ///
  /// In en, this message translates to:
  /// **'Postpone until'**
  String get carePostponeSheetTitle;

  /// No description provided for @carePostponeNoEndDate.
  ///
  /// In en, this message translates to:
  /// **'No end date (pause)'**
  String get carePostponeNoEndDate;

  /// No description provided for @carePostponeUntilLabel.
  ///
  /// In en, this message translates to:
  /// **'Postpone until'**
  String get carePostponeUntilLabel;

  /// No description provided for @carePostponeConfirmPause.
  ///
  /// In en, this message translates to:
  /// **'Pause'**
  String get carePostponeConfirmPause;

  /// No description provided for @carePostponeConfirmUntil.
  ///
  /// In en, this message translates to:
  /// **'Postpone until'**
  String get carePostponeConfirmUntil;

  /// No description provided for @carePostponePauseConsequence.
  ///
  /// In en, this message translates to:
  /// **'Reminders stop until you resume.'**
  String get carePostponePauseConsequence;

  /// No description provided for @carePostponeUntilAfterDoneConsequence.
  ///
  /// In en, this message translates to:
  /// **'The open date moves to {date}.'**
  String carePostponeUntilAfterDoneConsequence(String date);

  /// No description provided for @carePostponeUntilFixedConsequence.
  ///
  /// In en, this message translates to:
  /// **'Care stays paused until {date}, then resumes automatically.'**
  String carePostponeUntilFixedConsequence(String date);

  /// No description provided for @careResumeSheetTitle.
  ///
  /// In en, this message translates to:
  /// **'Resume'**
  String get careResumeSheetTitle;

  /// No description provided for @careResumeDefaultHint.
  ///
  /// In en, this message translates to:
  /// **'This is when it would have been.'**
  String get careResumeDefaultHint;

  /// No description provided for @careItemEstablishedBody.
  ///
  /// In en, this message translates to:
  /// **'Part of {petName}\'s regular care.'**
  String careItemEstablishedBody(String petName);

  /// No description provided for @deleteEntryNamedConfirm.
  ///
  /// In en, this message translates to:
  /// **'Delete \"{name}\"? This cannot be undone.'**
  String deleteEntryNamedConfirm(String name);

  /// No description provided for @deleteRecurringEntryNamedConfirm.
  ///
  /// In en, this message translates to:
  /// **'Delete \"{name}\"? All iterations of this recurring event will be permanently removed.'**
  String deleteRecurringEntryNamedConfirm(String name);

  /// No description provided for @failedToDelete.
  ///
  /// In en, this message translates to:
  /// **'Failed to delete: {error}'**
  String failedToDelete(String error);

  /// No description provided for @failedToLoadHistory.
  ///
  /// In en, this message translates to:
  /// **'Failed to load history: {error}'**
  String failedToLoadHistory(String error);

  /// No description provided for @petLabel.
  ///
  /// In en, this message translates to:
  /// **'Pet'**
  String get petLabel;

  /// No description provided for @unknownPet.
  ///
  /// In en, this message translates to:
  /// **'Unknown pet'**
  String get unknownPet;

  /// No description provided for @selectPets.
  ///
  /// In en, this message translates to:
  /// **'Select Pets'**
  String get selectPets;

  /// No description provided for @atLeastOnePetMustBeSelected.
  ///
  /// In en, this message translates to:
  /// **'At least one pet must be selected'**
  String get atLeastOnePetMustBeSelected;

  /// No description provided for @selectMultiplePetsHint.
  ///
  /// In en, this message translates to:
  /// **'Select multiple pets to create an entry for each'**
  String get selectMultiplePetsHint;

  /// No description provided for @selectAll.
  ///
  /// In en, this message translates to:
  /// **'Select All'**
  String get selectAll;

  /// No description provided for @clearSelection.
  ///
  /// In en, this message translates to:
  /// **'Clear'**
  String get clearSelection;

  /// No description provided for @tapToChangeDate.
  ///
  /// In en, this message translates to:
  /// **'Tap to change date'**
  String get tapToChangeDate;

  /// No description provided for @cameraOption.
  ///
  /// In en, this message translates to:
  /// **'Camera'**
  String get cameraOption;

  /// No description provided for @galleryFilesOption.
  ///
  /// In en, this message translates to:
  /// **'Gallery / Files'**
  String get galleryFilesOption;

  /// No description provided for @photoCountLabel.
  ///
  /// In en, this message translates to:
  /// **'{count}/4 Documents'**
  String photoCountLabel(int count);

  /// No description provided for @pendingUploadSuffix.
  ///
  /// In en, this message translates to:
  /// **' ({count} will upload on save)'**
  String pendingUploadSuffix(int count);

  /// No description provided for @pendingLabel.
  ///
  /// In en, this message translates to:
  /// **'Pending'**
  String get pendingLabel;

  /// No description provided for @unsupportedDocumentFormat.
  ///
  /// In en, this message translates to:
  /// **'Only JPG, PNG, and PDF documents are supported'**
  String get unsupportedDocumentFormat;

  /// No description provided for @documentTooLarge.
  ///
  /// In en, this message translates to:
  /// **'Document must be 2 MB or smaller'**
  String get documentTooLarge;

  /// No description provided for @home.
  ///
  /// In en, this message translates to:
  /// **'Home'**
  String get home;

  /// No description provided for @settings.
  ///
  /// In en, this message translates to:
  /// **'Settings'**
  String get settings;

  /// No description provided for @upcomingEvents.
  ///
  /// In en, this message translates to:
  /// **'Upcoming events'**
  String get upcomingEvents;

  /// No description provided for @invite.
  ///
  /// In en, this message translates to:
  /// **'Invite'**
  String get invite;

  /// No description provided for @contact.
  ///
  /// In en, this message translates to:
  /// **'Contact'**
  String get contact;

  /// No description provided for @contactHubTitle.
  ///
  /// In en, this message translates to:
  /// **'Contact'**
  String get contactHubTitle;

  /// No description provided for @contactHubSubtitle.
  ///
  /// In en, this message translates to:
  /// **'Choose the channel that fits your message. Help & Support uses our in-app form; other topics can reach us by email.'**
  String get contactHubSubtitle;

  /// No description provided for @contactHubHelpSupportTitle.
  ///
  /// In en, this message translates to:
  /// **'Help & Support'**
  String get contactHubHelpSupportTitle;

  /// No description provided for @contactHubHelpSupportDescription.
  ///
  /// In en, this message translates to:
  /// **'Report a bug, suggest an improvement, or ask about your account or billing.'**
  String get contactHubHelpSupportDescription;

  /// No description provided for @contactHubPartnershipsTitle.
  ///
  /// In en, this message translates to:
  /// **'Partnerships'**
  String get contactHubPartnershipsTitle;

  /// No description provided for @contactHubPartnershipsDescription.
  ///
  /// In en, this message translates to:
  /// **'Shelters, rescues, vets, and other organisations interested in AgathaTrack.'**
  String get contactHubPartnershipsDescription;

  /// No description provided for @contactHubLegalPrivacyTitle.
  ///
  /// In en, this message translates to:
  /// **'Legal & Privacy'**
  String get contactHubLegalPrivacyTitle;

  /// No description provided for @contactHubLegalPrivacyDescription.
  ///
  /// In en, this message translates to:
  /// **'Privacy rights, legal notices, and data-processing questions.'**
  String get contactHubLegalPrivacyDescription;

  /// No description provided for @contactHubMailboxesTitle.
  ///
  /// In en, this message translates to:
  /// **'Email addresses'**
  String get contactHubMailboxesTitle;

  /// No description provided for @contactHubMailboxContact.
  ///
  /// In en, this message translates to:
  /// **'General'**
  String get contactHubMailboxContact;

  /// No description provided for @contactHubMailboxSupport.
  ///
  /// In en, this message translates to:
  /// **'Support'**
  String get contactHubMailboxSupport;

  /// No description provided for @contactHubMailboxLegal.
  ///
  /// In en, this message translates to:
  /// **'Legal & privacy'**
  String get contactHubMailboxLegal;

  /// No description provided for @contactHubMailboxPartnerships.
  ///
  /// In en, this message translates to:
  /// **'Partnerships'**
  String get contactHubMailboxPartnerships;

  /// No description provided for @contactHubGeneralLine.
  ///
  /// In en, this message translates to:
  /// **'You can also reach us any time at {email}.'**
  String contactHubGeneralLine(String email);

  /// No description provided for @supportFormIntro.
  ///
  /// In en, this message translates to:
  /// **'Tell us what happened. We reply by email with your reference number.'**
  String get supportFormIntro;

  /// No description provided for @supportFormCategoryLabel.
  ///
  /// In en, this message translates to:
  /// **'Category'**
  String get supportFormCategoryLabel;

  /// No description provided for @supportFormCategoryBug.
  ///
  /// In en, this message translates to:
  /// **'Bug'**
  String get supportFormCategoryBug;

  /// No description provided for @supportFormCategorySuggestion.
  ///
  /// In en, this message translates to:
  /// **'Suggestion'**
  String get supportFormCategorySuggestion;

  /// No description provided for @supportFormCategoryAccount.
  ///
  /// In en, this message translates to:
  /// **'Account'**
  String get supportFormCategoryAccount;

  /// No description provided for @supportFormCategoryBilling.
  ///
  /// In en, this message translates to:
  /// **'Billing'**
  String get supportFormCategoryBilling;

  /// No description provided for @supportFormTitleLabel.
  ///
  /// In en, this message translates to:
  /// **'Title'**
  String get supportFormTitleLabel;

  /// No description provided for @supportFormDescriptionLabel.
  ///
  /// In en, this message translates to:
  /// **'Description'**
  String get supportFormDescriptionLabel;

  /// No description provided for @supportFormEmailLabel.
  ///
  /// In en, this message translates to:
  /// **'Your email'**
  String get supportFormEmailLabel;

  /// No description provided for @supportFormEmailHint.
  ///
  /// In en, this message translates to:
  /// **'We send your receipt to this address.'**
  String get supportFormEmailHint;

  /// No description provided for @supportFormExpectedLabel.
  ///
  /// In en, this message translates to:
  /// **'What you expected'**
  String get supportFormExpectedLabel;

  /// No description provided for @supportFormActualLabel.
  ///
  /// In en, this message translates to:
  /// **'What happened instead'**
  String get supportFormActualLabel;

  /// No description provided for @supportFormStepsLabel.
  ///
  /// In en, this message translates to:
  /// **'Steps to reproduce'**
  String get supportFormStepsLabel;

  /// No description provided for @supportFormFrequencyLabel.
  ///
  /// In en, this message translates to:
  /// **'How often'**
  String get supportFormFrequencyLabel;

  /// No description provided for @supportFormFrequencyAlways.
  ///
  /// In en, this message translates to:
  /// **'Every time'**
  String get supportFormFrequencyAlways;

  /// No description provided for @supportFormFrequencySometimes.
  ///
  /// In en, this message translates to:
  /// **'Sometimes'**
  String get supportFormFrequencySometimes;

  /// No description provided for @supportFormFrequencyOnce.
  ///
  /// In en, this message translates to:
  /// **'Once'**
  String get supportFormFrequencyOnce;

  /// No description provided for @supportFormSubmit.
  ///
  /// In en, this message translates to:
  /// **'Send request'**
  String get supportFormSubmit;

  /// No description provided for @supportFormSubmitting.
  ///
  /// In en, this message translates to:
  /// **'Sending…'**
  String get supportFormSubmitting;

  /// No description provided for @supportFormErrorSummaryTitle.
  ///
  /// In en, this message translates to:
  /// **'There is a problem with this form'**
  String get supportFormErrorSummaryTitle;

  /// No description provided for @supportFormErrorSummaryFieldCount.
  ///
  /// In en, this message translates to:
  /// **'{count, plural, one{1 field needs your attention.} other{{count} fields need your attention.}}'**
  String supportFormErrorSummaryFieldCount(int count);

  /// No description provided for @supportFormValidationTitleRequired.
  ///
  /// In en, this message translates to:
  /// **'Enter a title.'**
  String get supportFormValidationTitleRequired;

  /// No description provided for @supportFormValidationTitleTooLong.
  ///
  /// In en, this message translates to:
  /// **'Title is too long.'**
  String get supportFormValidationTitleTooLong;

  /// No description provided for @supportFormValidationDescriptionRequired.
  ///
  /// In en, this message translates to:
  /// **'Enter a description.'**
  String get supportFormValidationDescriptionRequired;

  /// No description provided for @supportFormValidationDescriptionTooLong.
  ///
  /// In en, this message translates to:
  /// **'Description is too long.'**
  String get supportFormValidationDescriptionTooLong;

  /// No description provided for @supportFormValidationEmailRequired.
  ///
  /// In en, this message translates to:
  /// **'Enter your email address.'**
  String get supportFormValidationEmailRequired;

  /// No description provided for @supportFormValidationEmailInvalid.
  ///
  /// In en, this message translates to:
  /// **'Enter a valid email address.'**
  String get supportFormValidationEmailInvalid;

  /// No description provided for @supportFormValidationEmailTooLong.
  ///
  /// In en, this message translates to:
  /// **'Email address is too long.'**
  String get supportFormValidationEmailTooLong;

  /// No description provided for @supportFormSuccessTitle.
  ///
  /// In en, this message translates to:
  /// **'Request received'**
  String get supportFormSuccessTitle;

  /// No description provided for @supportFormSuccessBody.
  ///
  /// In en, this message translates to:
  /// **'Your reference is {reference}. Keep it for your records — we have emailed you a receipt.'**
  String supportFormSuccessBody(String reference);

  /// No description provided for @supportFormSuccessAnnouncement.
  ///
  /// In en, this message translates to:
  /// **'Request received. Your reference is {reference}.'**
  String supportFormSuccessAnnouncement(String reference);

  /// No description provided for @supportFormCopyReference.
  ///
  /// In en, this message translates to:
  /// **'Copy reference'**
  String get supportFormCopyReference;

  /// No description provided for @supportFormErrorGeneric.
  ///
  /// In en, this message translates to:
  /// **'We could not send your request. Try again or email support@agathatrack.com.'**
  String get supportFormErrorGeneric;

  /// No description provided for @supportFormErrorRateLimited.
  ///
  /// In en, this message translates to:
  /// **'Too many requests. Wait a moment or email support@agathatrack.com.'**
  String get supportFormErrorRateLimited;

  /// No description provided for @supportFormErrorSessionExpired.
  ///
  /// In en, this message translates to:
  /// **'Your session expired. Reload the page and sign in again.'**
  String get supportFormErrorSessionExpired;

  /// No description provided for @supportScreenshotSectionTitle.
  ///
  /// In en, this message translates to:
  /// **'Screenshots (optional)'**
  String get supportScreenshotSectionTitle;

  /// No description provided for @supportScreenshotPiiNotice.
  ///
  /// In en, this message translates to:
  /// **'Screenshots may show personal information. Remove anything you do not want our team to store.'**
  String get supportScreenshotPiiNotice;

  /// No description provided for @supportScreenshotAddButton.
  ///
  /// In en, this message translates to:
  /// **'Add screenshot'**
  String get supportScreenshotAddButton;

  /// No description provided for @supportScreenshotRemoveButton.
  ///
  /// In en, this message translates to:
  /// **'Remove screenshot'**
  String get supportScreenshotRemoveButton;

  /// No description provided for @supportScreenshotErrorTooMany.
  ///
  /// In en, this message translates to:
  /// **'You can attach at most three screenshots.'**
  String get supportScreenshotErrorTooMany;

  /// No description provided for @supportScreenshotErrorType.
  ///
  /// In en, this message translates to:
  /// **'Only PNG, JPEG, or WebP images are allowed.'**
  String get supportScreenshotErrorType;

  /// No description provided for @supportScreenshotErrorFileTooLarge.
  ///
  /// In en, this message translates to:
  /// **'Each screenshot must be 2 MB or smaller.'**
  String get supportScreenshotErrorFileTooLarge;

  /// No description provided for @supportScreenshotErrorTotalTooLarge.
  ///
  /// In en, this message translates to:
  /// **'Total screenshot size must be 6 MB or less.'**
  String get supportScreenshotErrorTotalTooLarge;

  /// No description provided for @supportStaffQueueTitle.
  ///
  /// In en, this message translates to:
  /// **'Support queue'**
  String get supportStaffQueueTitle;

  /// No description provided for @supportStaffQueueEmpty.
  ///
  /// In en, this message translates to:
  /// **'No support requests yet.'**
  String get supportStaffQueueEmpty;

  /// No description provided for @supportStaffQueueForbidden.
  ///
  /// In en, this message translates to:
  /// **'You do not have access to the support queue.'**
  String get supportStaffQueueForbidden;

  /// No description provided for @supportStaffQueueLoadError.
  ///
  /// In en, this message translates to:
  /// **'We could not load the support queue. Try again in a moment.'**
  String get supportStaffQueueLoadError;

  /// No description provided for @supportStaffTicketDetailTitle.
  ///
  /// In en, this message translates to:
  /// **'Support request'**
  String get supportStaffTicketDetailTitle;

  /// No description provided for @supportStaffOutboxSection.
  ///
  /// In en, this message translates to:
  /// **'Outbox'**
  String get supportStaffOutboxSection;

  /// No description provided for @supportStaffOutboxEmpty.
  ///
  /// In en, this message translates to:
  /// **'No outbox rows for this ticket.'**
  String get supportStaffOutboxEmpty;

  /// No description provided for @supportStaffAttachmentsSection.
  ///
  /// In en, this message translates to:
  /// **'Screenshots'**
  String get supportStaffAttachmentsSection;

  /// No description provided for @supportStaffAttachmentsEmpty.
  ///
  /// In en, this message translates to:
  /// **'No screenshots on this ticket.'**
  String get supportStaffAttachmentsEmpty;

  /// No description provided for @supportStaffOutboxAlertTooltip.
  ///
  /// In en, this message translates to:
  /// **'Blocked, failed, or disabled outbox row'**
  String get supportStaffOutboxAlertTooltip;

  /// No description provided for @supportStaffDescriptionHeading.
  ///
  /// In en, this message translates to:
  /// **'Description'**
  String get supportStaffDescriptionHeading;

  /// No description provided for @supportStaffReporterLine.
  ///
  /// In en, this message translates to:
  /// **'Reporter: {email}'**
  String supportStaffReporterLine(String email);

  /// No description provided for @supportStaffGitHubIssue.
  ///
  /// In en, this message translates to:
  /// **'GitHub issue #{number}'**
  String supportStaffGitHubIssue(int number);

  /// No description provided for @supportStaffAttachmentBytes.
  ///
  /// In en, this message translates to:
  /// **'{bytes} bytes'**
  String supportStaffAttachmentBytes(int bytes);

  /// No description provided for @continueButton.
  ///
  /// In en, this message translates to:
  /// **'Continue'**
  String get continueButton;

  /// No description provided for @experienceChooserTitle.
  ///
  /// In en, this message translates to:
  /// **'How will you use AgathaTrack?'**
  String get experienceChooserTitle;

  /// No description provided for @experienceChooserSubtitle.
  ///
  /// In en, this message translates to:
  /// **'Choose the experience that fits what you need today.'**
  String get experienceChooserSubtitle;

  /// No description provided for @ftueTitle.
  ///
  /// In en, this message translates to:
  /// **'Welcome to AgathaTrack'**
  String get ftueTitle;

  /// No description provided for @ftueSubtitle.
  ///
  /// In en, this message translates to:
  /// **'What would you like to do first?'**
  String get ftueSubtitle;

  /// No description provided for @ftueActionTrackPetsTitle.
  ///
  /// In en, this message translates to:
  /// **'Track my pets'**
  String get ftueActionTrackPetsTitle;

  /// No description provided for @ftueActionTrackPetsSubtitle.
  ///
  /// In en, this message translates to:
  /// **'Add a pet and start tracking care, reminders, and vet visits.'**
  String get ftueActionTrackPetsSubtitle;

  /// No description provided for @ftueActionRunShelterTitle.
  ///
  /// In en, this message translates to:
  /// **'Run a shelter or rescue'**
  String get ftueActionRunShelterTitle;

  /// No description provided for @ftueActionRunShelterSubtitle.
  ///
  /// In en, this message translates to:
  /// **'Set up your organisation workspace and manage inventory pets.'**
  String get ftueActionRunShelterSubtitle;

  /// No description provided for @ftueActionFosteringTitle.
  ///
  /// In en, this message translates to:
  /// **'I\'m fostering a pet'**
  String get ftueActionFosteringTitle;

  /// No description provided for @ftueActionFosteringSubtitle.
  ///
  /// In en, this message translates to:
  /// **'Open a share link or start from your foster dashboard.'**
  String get ftueActionFosteringSubtitle;

  /// No description provided for @ftueFosteringDialogTitle.
  ///
  /// In en, this message translates to:
  /// **'Fostering a pet'**
  String get ftueFosteringDialogTitle;

  /// No description provided for @ftueFosteringDialogBody.
  ///
  /// In en, this message translates to:
  /// **'If your shelter sent you a share link, paste the code below. You can also skip and explore the app.'**
  String get ftueFosteringDialogBody;

  /// No description provided for @noPetsExploreShelters.
  ///
  /// In en, this message translates to:
  /// **'Explore shelters and rescues'**
  String get noPetsExploreShelters;

  /// No description provided for @shelterSettings.
  ///
  /// In en, this message translates to:
  /// **'Shelter settings'**
  String get shelterSettings;

  /// No description provided for @remindChipNone.
  ///
  /// In en, this message translates to:
  /// **'None'**
  String get remindChipNone;

  /// No description provided for @remindChipOneDay.
  ///
  /// In en, this message translates to:
  /// **'1 day'**
  String get remindChipOneDay;

  /// No description provided for @remindChipThreeDays.
  ///
  /// In en, this message translates to:
  /// **'3 days'**
  String get remindChipThreeDays;

  /// No description provided for @remindChipOneWeek.
  ///
  /// In en, this message translates to:
  /// **'1 week'**
  String get remindChipOneWeek;

  /// No description provided for @experiencePetCareTitle.
  ///
  /// In en, this message translates to:
  /// **'Pet Care'**
  String get experiencePetCareTitle;

  /// No description provided for @experiencePetCareSubtitle.
  ///
  /// In en, this message translates to:
  /// **'Track care, reminders, and shared looking-after for your pets.'**
  String get experiencePetCareSubtitle;

  /// No description provided for @experienceOrganizationTitle.
  ///
  /// In en, this message translates to:
  /// **'Shelter / Organisation'**
  String get experienceOrganizationTitle;

  /// No description provided for @experienceOrganizationSubtitle.
  ///
  /// In en, this message translates to:
  /// **'Manage pets, fosters, adoptions, and your team.'**
  String get experienceOrganizationSubtitle;

  /// No description provided for @experienceBoardingTitle.
  ///
  /// In en, this message translates to:
  /// **'Pet boarding'**
  String get experienceBoardingTitle;

  /// No description provided for @experienceBoardingSubtitle.
  ///
  /// In en, this message translates to:
  /// **'Coming soon'**
  String get experienceBoardingSubtitle;

  /// No description provided for @experienceRememberChoice.
  ///
  /// In en, this message translates to:
  /// **'Remember my choice for next time'**
  String get experienceRememberChoice;

  /// No description provided for @experienceRememberChoiceHint.
  ///
  /// In en, this message translates to:
  /// **'You can change your default view later in Settings.'**
  String get experienceRememberChoiceHint;

  /// No description provided for @experienceOrgView.
  ///
  /// In en, this message translates to:
  /// **'Shelters view'**
  String get experienceOrgView;

  /// No description provided for @drawerCreateOrg.
  ///
  /// In en, this message translates to:
  /// **'Create an organisation'**
  String get drawerCreateOrg;

  /// No description provided for @orgNotificationsDrawer.
  ///
  /// In en, this message translates to:
  /// **'Organisation notifications'**
  String get orgNotificationsDrawer;

  /// No description provided for @petCareNotificationsDrawer.
  ///
  /// In en, this message translates to:
  /// **'Pet Care notifications'**
  String get petCareNotificationsDrawer;

  /// No description provided for @myVets.
  ///
  /// In en, this message translates to:
  /// **'Veterinary team'**
  String get myVets;

  /// No description provided for @vetTeamEyebrow.
  ///
  /// In en, this message translates to:
  /// **'VETERINARY TEAM'**
  String get vetTeamEyebrow;

  /// No description provided for @vetTeamClinicSubtitle.
  ///
  /// In en, this message translates to:
  /// **'Veterinary clinic'**
  String get vetTeamClinicSubtitle;

  /// No description provided for @allVetTeams.
  ///
  /// In en, this message translates to:
  /// **'All Vets'**
  String get allVetTeams;

  /// No description provided for @allAbsences.
  ///
  /// In en, this message translates to:
  /// **'All absences'**
  String get allAbsences;

  /// No description provided for @collectionFilterPersonal.
  ///
  /// In en, this message translates to:
  /// **'Personal'**
  String get collectionFilterPersonal;

  /// No description provided for @petCareDashboardTitle.
  ///
  /// In en, this message translates to:
  /// **'Pet Care dashboard'**
  String get petCareDashboardTitle;

  /// No description provided for @upcomingPetEvents.
  ///
  /// In en, this message translates to:
  /// **'Upcoming Pet Events'**
  String get upcomingPetEvents;

  /// No description provided for @dueAndOverdue.
  ///
  /// In en, this message translates to:
  /// **'Due and Overdue'**
  String get dueAndOverdue;

  /// No description provided for @allEvents.
  ///
  /// In en, this message translates to:
  /// **'All Events'**
  String get allEvents;

  /// No description provided for @allVets.
  ///
  /// In en, this message translates to:
  /// **'All Vets'**
  String get allVets;

  /// No description provided for @manageVeterinarians.
  ///
  /// In en, this message translates to:
  /// **'Manage veterinarians'**
  String get manageVeterinarians;

  /// No description provided for @addAnEvent.
  ///
  /// In en, this message translates to:
  /// **'Add an event'**
  String get addAnEvent;

  /// No description provided for @dashboardAddPet.
  ///
  /// In en, this message translates to:
  /// **'Add a pet'**
  String get dashboardAddPet;

  /// No description provided for @vetLinkedPetCount.
  ///
  /// In en, this message translates to:
  /// **'{count, plural, =1{1 pet} other{{count} pets}}'**
  String vetLinkedPetCount(int count);

  /// No description provided for @vetTeamCaringForPets.
  ///
  /// In en, this message translates to:
  /// **'{count, plural, =1{Caring for 1 pet} other{Caring for {count} pets}}'**
  String vetTeamCaringForPets(int count);

  /// No description provided for @vetLinkedPets.
  ///
  /// In en, this message translates to:
  /// **'Linked pets'**
  String get vetLinkedPets;

  /// No description provided for @vetTeam.
  ///
  /// In en, this message translates to:
  /// **'Veterinary team'**
  String get vetTeam;

  /// No description provided for @vetTeamPetsCaredFor.
  ///
  /// In en, this message translates to:
  /// **'Pets cared for'**
  String get vetTeamPetsCaredFor;

  /// No description provided for @vetTeamNoLinkedPets.
  ///
  /// In en, this message translates to:
  /// **'No pets are currently linked to this veterinary team.'**
  String get vetTeamNoLinkedPets;

  /// No description provided for @vetTeamClinicType.
  ///
  /// In en, this message translates to:
  /// **'Veterinary clinic'**
  String get vetTeamClinicType;

  /// No description provided for @vetTeamOptions.
  ///
  /// In en, this message translates to:
  /// **'Veterinary team options'**
  String get vetTeamOptions;

  /// No description provided for @editVetTeam.
  ///
  /// In en, this message translates to:
  /// **'Edit veterinary team'**
  String get editVetTeam;

  /// No description provided for @vetNotFound.
  ///
  /// In en, this message translates to:
  /// **'Veterinarian not found'**
  String get vetNotFound;

  /// No description provided for @selectPetForWeight.
  ///
  /// In en, this message translates to:
  /// **'Select a pet for weight entry'**
  String get selectPetForWeight;

  /// No description provided for @selectPetForEvent.
  ///
  /// In en, this message translates to:
  /// **'Select a pet for this event'**
  String get selectPetForEvent;

  /// No description provided for @orgVets.
  ///
  /// In en, this message translates to:
  /// **'Org vets'**
  String get orgVets;

  /// No description provided for @myOrganisation.
  ///
  /// In en, this message translates to:
  /// **'My Organisation'**
  String get myOrganisation;

  /// No description provided for @experiencePetCareView.
  ///
  /// In en, this message translates to:
  /// **'Pet Care view'**
  String get experiencePetCareView;

  /// No description provided for @experienceDefaultSettingTitle.
  ///
  /// In en, this message translates to:
  /// **'Default experience'**
  String get experienceDefaultSettingTitle;

  /// No description provided for @experienceDefaultSettingSubtitle.
  ///
  /// In en, this message translates to:
  /// **'Used when you sign in. You can still switch anytime from the menu.'**
  String get experienceDefaultSettingSubtitle;

  /// No description provided for @experienceShowOrganisationSectionTitle.
  ///
  /// In en, this message translates to:
  /// **'Show shelters section'**
  String get experienceShowOrganisationSectionTitle;

  /// No description provided for @experienceShowOrganisationSectionSubtitle.
  ///
  /// In en, this message translates to:
  /// **'Adds Shelters to the menu so you can create or manage a shelter or rescue.'**
  String get experienceShowOrganisationSectionSubtitle;

  /// No description provided for @experienceShowOrganisationSectionMemberLocked.
  ///
  /// In en, this message translates to:
  /// **'Shelters stay visible because you belong to at least one shelter.'**
  String get experienceShowOrganisationSectionMemberLocked;

  /// No description provided for @experiencePetCareInviteHint.
  ///
  /// In en, this message translates to:
  /// **'Add a pet or open a pet profile to share care with someone.'**
  String get experiencePetCareInviteHint;

  /// No description provided for @experienceOrganizationInviteHint.
  ///
  /// In en, this message translates to:
  /// **'Invite team members to help run your organisation.'**
  String get experienceOrganizationInviteHint;

  /// No description provided for @petCareOnboardingTitle.
  ///
  /// In en, this message translates to:
  /// **'Get started'**
  String get petCareOnboardingTitle;

  /// No description provided for @petCareOnboardingSkip.
  ///
  /// In en, this message translates to:
  /// **'Skip for now'**
  String get petCareOnboardingSkip;

  /// No description provided for @petCareOnboardingWelcomeTitle.
  ///
  /// In en, this message translates to:
  /// **'Welcome to AgathaTrack'**
  String get petCareOnboardingWelcomeTitle;

  /// No description provided for @petCareOnboardingWelcomeBody.
  ///
  /// In en, this message translates to:
  /// **'Add your first pet to start tracking their care.'**
  String get petCareOnboardingWelcomeBody;

  /// No description provided for @petCareOnboardingGetStarted.
  ///
  /// In en, this message translates to:
  /// **'Get started'**
  String get petCareOnboardingGetStarted;

  /// No description provided for @petCareOnboardingPetStepTitle.
  ///
  /// In en, this message translates to:
  /// **'Add your first pet'**
  String get petCareOnboardingPetStepTitle;

  /// No description provided for @petCareOnboardingPetStepBody.
  ///
  /// In en, this message translates to:
  /// **'Tell us who you are caring for. You can add more details later.'**
  String get petCareOnboardingPetStepBody;

  /// No description provided for @petCareOnboardingReminderStepTitle.
  ///
  /// In en, this message translates to:
  /// **'Set your first reminder'**
  String get petCareOnboardingReminderStepTitle;

  /// No description provided for @petCareOnboardingReminderStepBody.
  ///
  /// In en, this message translates to:
  /// **'Medications, preventives, and vet visits — we will remind you when they are due.'**
  String get petCareOnboardingReminderStepBody;

  /// No description provided for @petCareOnboardingReminderNameLabel.
  ///
  /// In en, this message translates to:
  /// **'Reminder name'**
  String get petCareOnboardingReminderNameLabel;

  /// No description provided for @petCareOnboardingFinish.
  ///
  /// In en, this message translates to:
  /// **'Finish setup'**
  String get petCareOnboardingFinish;

  /// No description provided for @orgOnboardingTitle.
  ///
  /// In en, this message translates to:
  /// **'Set up your organisation'**
  String get orgOnboardingTitle;

  /// No description provided for @orgOnboardingSkip.
  ///
  /// In en, this message translates to:
  /// **'Skip for now'**
  String get orgOnboardingSkip;

  /// No description provided for @orgOnboardingWelcomeTitle.
  ///
  /// In en, this message translates to:
  /// **'Welcome to your organisation workspace'**
  String get orgOnboardingWelcomeTitle;

  /// No description provided for @orgOnboardingWelcomeBody.
  ///
  /// In en, this message translates to:
  /// **'Create your organisation profile, add your first inventory pet, and set a reminder to stay on top of care.'**
  String get orgOnboardingWelcomeBody;

  /// No description provided for @orgOnboardingGetStarted.
  ///
  /// In en, this message translates to:
  /// **'Get started'**
  String get orgOnboardingGetStarted;

  /// No description provided for @orgOnboardingOrgStepTitle.
  ///
  /// In en, this message translates to:
  /// **'Create your organisation'**
  String get orgOnboardingOrgStepTitle;

  /// No description provided for @orgOnboardingOrgStepBody.
  ///
  /// In en, this message translates to:
  /// **'Tell us about your shelter or organisation. You can add more details later.'**
  String get orgOnboardingOrgStepBody;

  /// No description provided for @orgOnboardingPetStepTitle.
  ///
  /// In en, this message translates to:
  /// **'Add your first inventory pet'**
  String get orgOnboardingPetStepTitle;

  /// No description provided for @orgOnboardingPetStepBody.
  ///
  /// In en, this message translates to:
  /// **'Add a pet your organisation is caring for. Foster and adoption workflows come next.'**
  String get orgOnboardingPetStepBody;

  /// No description provided for @orgOnboardingReminderStepTitle.
  ///
  /// In en, this message translates to:
  /// **'Set your first reminder'**
  String get orgOnboardingReminderStepTitle;

  /// No description provided for @orgOnboardingReminderStepBody.
  ///
  /// In en, this message translates to:
  /// **'Medications, vaccines, and vet visits — we will remind your team when they are due.'**
  String get orgOnboardingReminderStepBody;

  /// No description provided for @orgOnboardingFinish.
  ///
  /// In en, this message translates to:
  /// **'Finish setup'**
  String get orgOnboardingFinish;

  /// No description provided for @failedToSaveOnboarding.
  ///
  /// In en, this message translates to:
  /// **'Could not save your setup: {error}'**
  String failedToSaveOnboarding(String error);

  /// No description provided for @sharedWithGroupTitle.
  ///
  /// In en, this message translates to:
  /// **'Shared with {name}'**
  String sharedWithGroupTitle(String name);

  /// No description provided for @fosteredViaGroupTitle.
  ///
  /// In en, this message translates to:
  /// **'Fostered via {orgName}'**
  String fosteredViaGroupTitle(String orgName);

  /// No description provided for @petResponsibilityGuardian.
  ///
  /// In en, this message translates to:
  /// **'You are the pet guardian'**
  String get petResponsibilityGuardian;

  /// No description provided for @petResponsibilityOrgCustody.
  ///
  /// In en, this message translates to:
  /// **'{orgName} · Organisation custody'**
  String petResponsibilityOrgCustody(String orgName);

  /// No description provided for @homeAllCaughtUp.
  ///
  /// In en, this message translates to:
  /// **'You\'re all caught up'**
  String get homeAllCaughtUp;

  /// No description provided for @homeNoDueEvents.
  ///
  /// In en, this message translates to:
  /// **'No events are overdue or due today.'**
  String get homeNoDueEvents;

  /// No description provided for @open.
  ///
  /// In en, this message translates to:
  /// **'Open'**
  String get open;

  /// No description provided for @viewOrganization.
  ///
  /// In en, this message translates to:
  /// **'View organisation'**
  String get viewOrganization;

  /// No description provided for @prospectsTitle.
  ///
  /// In en, this message translates to:
  /// **'Prospects'**
  String get prospectsTitle;

  /// No description provided for @prospectsEmpty.
  ///
  /// In en, this message translates to:
  /// **'No prospects yet'**
  String get prospectsEmpty;

  /// No description provided for @adoptionVisitsTitle.
  ///
  /// In en, this message translates to:
  /// **'Adoption visits'**
  String get adoptionVisitsTitle;

  /// No description provided for @adoptionVisitsEmpty.
  ///
  /// In en, this message translates to:
  /// **'No adoption visits scheduled'**
  String get adoptionVisitsEmpty;

  /// No description provided for @adoptionVisitOutcomePositive.
  ///
  /// In en, this message translates to:
  /// **'Positive'**
  String get adoptionVisitOutcomePositive;

  /// No description provided for @adoptionVisitOutcomeNegative.
  ///
  /// In en, this message translates to:
  /// **'Negative'**
  String get adoptionVisitOutcomeNegative;

  /// No description provided for @adoptionVisitOutcomeNoShow.
  ///
  /// In en, this message translates to:
  /// **'No show'**
  String get adoptionVisitOutcomeNoShow;

  /// No description provided for @adoptionVisitOutcomePending.
  ///
  /// In en, this message translates to:
  /// **'Outcome pending'**
  String get adoptionVisitOutcomePending;

  /// No description provided for @adoptionVisitOutcomeSaved.
  ///
  /// In en, this message translates to:
  /// **'Visit outcome recorded'**
  String get adoptionVisitOutcomeSaved;

  /// No description provided for @adoptionJourneyTitle.
  ///
  /// In en, this message translates to:
  /// **'Adoption journey'**
  String get adoptionJourneyTitle;

  /// No description provided for @adoptionJourneyStatusLabel.
  ///
  /// In en, this message translates to:
  /// **'Status'**
  String get adoptionJourneyStatusLabel;

  /// No description provided for @adoptionJourneyConditionsLabel.
  ///
  /// In en, this message translates to:
  /// **'Conditions'**
  String get adoptionJourneyConditionsLabel;

  /// No description provided for @adoptionJourneyMilestonesTitle.
  ///
  /// In en, this message translates to:
  /// **'Adoption milestones'**
  String get adoptionJourneyMilestonesTitle;

  /// No description provided for @adoptionJourneyMilestonesEmpty.
  ///
  /// In en, this message translates to:
  /// **'No milestones configured yet.'**
  String get adoptionJourneyMilestonesEmpty;

  /// No description provided for @adoptionJourneyStatusUnknown.
  ///
  /// In en, this message translates to:
  /// **'Unknown'**
  String get adoptionJourneyStatusUnknown;

  /// No description provided for @drawerPetCare.
  ///
  /// In en, this message translates to:
  /// **'Pet Care'**
  String get drawerPetCare;

  /// No description provided for @drawerOrganisation.
  ///
  /// In en, this message translates to:
  /// **'Shelters'**
  String get drawerOrganisation;

  /// No description provided for @drawerAccount.
  ///
  /// In en, this message translates to:
  /// **'Account'**
  String get drawerAccount;

  /// No description provided for @drawerItemUnreadSemantics.
  ///
  /// In en, this message translates to:
  /// **'{label}, {count} unread'**
  String drawerItemUnreadSemantics(String label, int count);

  /// No description provided for @notificationsBellTooltip.
  ///
  /// In en, this message translates to:
  /// **'Open notifications'**
  String get notificationsBellTooltip;

  /// No description provided for @sectionDrawerTooltip.
  ///
  /// In en, this message translates to:
  /// **'Open menu'**
  String get sectionDrawerTooltip;

  /// No description provided for @failedToLoadNotifications.
  ///
  /// In en, this message translates to:
  /// **'Failed to load notifications: {error}'**
  String failedToLoadNotifications(String error);

  /// No description provided for @notificationsLoadError.
  ///
  /// In en, this message translates to:
  /// **'We couldn\'t load your notifications'**
  String get notificationsLoadError;

  /// No description provided for @notificationPreferencesLoadError.
  ///
  /// In en, this message translates to:
  /// **'We couldn\'t load your notification settings'**
  String get notificationPreferencesLoadError;

  /// No description provided for @notificationPreferencesSaveFailed.
  ///
  /// In en, this message translates to:
  /// **'Your changes weren\'t saved. Try again.'**
  String get notificationPreferencesSaveFailed;

  /// No description provided for @notificationKindAll.
  ///
  /// In en, this message translates to:
  /// **'All'**
  String get notificationKindAll;

  /// No description provided for @notificationKindCare.
  ///
  /// In en, this message translates to:
  /// **'Care'**
  String get notificationKindCare;

  /// No description provided for @notificationKindOrganisation.
  ///
  /// In en, this message translates to:
  /// **'Organisation'**
  String get notificationKindOrganisation;

  /// No description provided for @notificationKindRelationship.
  ///
  /// In en, this message translates to:
  /// **'People'**
  String get notificationKindRelationship;

  /// No description provided for @notificationKindUpdate.
  ///
  /// In en, this message translates to:
  /// **'Update'**
  String get notificationKindUpdate;

  /// No description provided for @notificationKindAccountSecurity.
  ///
  /// In en, this message translates to:
  /// **'Account security'**
  String get notificationKindAccountSecurity;

  /// No description provided for @notificationKindSuggestion.
  ///
  /// In en, this message translates to:
  /// **'Suggestion'**
  String get notificationKindSuggestion;

  /// No description provided for @notificationProductAnnouncementsTitle.
  ///
  /// In en, this message translates to:
  /// **'Product update'**
  String get notificationProductAnnouncementsTitle;

  /// No description provided for @notificationProductAnnouncementsDismiss.
  ///
  /// In en, this message translates to:
  /// **'Dismiss announcements'**
  String get notificationProductAnnouncementsDismiss;

  /// No description provided for @notificationProductAnnouncementsSummary.
  ///
  /// In en, this message translates to:
  /// **'{count} product updates'**
  String notificationProductAnnouncementsSummary(int count);

  /// No description provided for @notificationInboxTabActivity.
  ///
  /// In en, this message translates to:
  /// **'Activity'**
  String get notificationInboxTabActivity;

  /// No description provided for @notificationInboxTabForYou.
  ///
  /// In en, this message translates to:
  /// **'Suggestions'**
  String get notificationInboxTabForYou;

  /// No description provided for @notificationCloseDrawer.
  ///
  /// In en, this message translates to:
  /// **'Close notifications'**
  String get notificationCloseDrawer;

  /// No description provided for @notificationInboxOverflowTooltip.
  ///
  /// In en, this message translates to:
  /// **'Notification options'**
  String get notificationInboxOverflowTooltip;

  /// No description provided for @notificationNeedsResponse.
  ///
  /// In en, this message translates to:
  /// **'Needs your response'**
  String get notificationNeedsResponse;

  /// No description provided for @notificationInboxAccountSection.
  ///
  /// In en, this message translates to:
  /// **'Account'**
  String get notificationInboxAccountSection;

  /// No description provided for @notificationFromOrganization.
  ///
  /// In en, this message translates to:
  /// **'From: {organization}'**
  String notificationFromOrganization(String organization);

  /// No description provided for @notificationInboxActivityEmpty.
  ///
  /// In en, this message translates to:
  /// **'Nothing new. When someone shares a pet or joins your household, you\'ll see it here.'**
  String get notificationInboxActivityEmpty;

  /// No description provided for @notificationInboxForYouEmpty.
  ///
  /// In en, this message translates to:
  /// **'No suggestions right now.'**
  String get notificationInboxForYouEmpty;

  /// No description provided for @notificationInboxForYouSuggestionsOff.
  ///
  /// In en, this message translates to:
  /// **'Agatha Suggestions are off. Turn them on here when you want Agatha to look for care insights again.'**
  String get notificationInboxForYouSuggestionsOff;

  /// No description provided for @notificationSettingsMatrixTitle.
  ///
  /// In en, this message translates to:
  /// **'Inbox & delivery'**
  String get notificationSettingsMatrixTitle;

  /// No description provided for @notificationSettingsMatrixHelp.
  ///
  /// In en, this message translates to:
  /// **'Choose how each category reaches you. In-app items always appear in your inbox when enabled.'**
  String get notificationSettingsMatrixHelp;

  /// No description provided for @notificationSettingsColumnCategory.
  ///
  /// In en, this message translates to:
  /// **'Category'**
  String get notificationSettingsColumnCategory;

  /// No description provided for @notificationSettingsColumnInbox.
  ///
  /// In en, this message translates to:
  /// **'In-app'**
  String get notificationSettingsColumnInbox;

  /// No description provided for @notificationSettingsColumnPush.
  ///
  /// In en, this message translates to:
  /// **'Push'**
  String get notificationSettingsColumnPush;

  /// No description provided for @notificationSettingsColumnEmail.
  ///
  /// In en, this message translates to:
  /// **'Email'**
  String get notificationSettingsColumnEmail;

  /// No description provided for @notificationSettingsCategoryInvites.
  ///
  /// In en, this message translates to:
  /// **'Invites & requests'**
  String get notificationSettingsCategoryInvites;

  /// No description provided for @notificationSettingsCategoryAccess.
  ///
  /// In en, this message translates to:
  /// **'Access & membership'**
  String get notificationSettingsCategoryAccess;

  /// No description provided for @notificationSettingsCategoryOrg.
  ///
  /// In en, this message translates to:
  /// **'Organisation & foster'**
  String get notificationSettingsCategoryOrg;

  /// No description provided for @notificationSettingsCategorySuggestions.
  ///
  /// In en, this message translates to:
  /// **'Agatha Suggestions'**
  String get notificationSettingsCategorySuggestions;

  /// No description provided for @notificationSettingsCategoryAccountSecurity.
  ///
  /// In en, this message translates to:
  /// **'Account security'**
  String get notificationSettingsCategoryAccountSecurity;

  /// No description provided for @notificationSettingsCategorySubscription.
  ///
  /// In en, this message translates to:
  /// **'Subscription'**
  String get notificationSettingsCategorySubscription;

  /// No description provided for @notificationSettingsInboxAlways.
  ///
  /// In en, this message translates to:
  /// **'Always'**
  String get notificationSettingsInboxAlways;

  /// No description provided for @notificationSettingsMandatoryLock.
  ///
  /// In en, this message translates to:
  /// **'Sent for your account\'s security'**
  String get notificationSettingsMandatoryLock;

  /// No description provided for @notificationSettingsPushOsHint.
  ///
  /// In en, this message translates to:
  /// **'Push is off for Agatha in your device settings. Open your device settings to allow notifications.'**
  String get notificationSettingsPushOsHint;

  /// No description provided for @notificationSettingsAgathaComputationHelp.
  ///
  /// In en, this message translates to:
  /// **'Turning Agatha Suggestions off stops them being computed on our servers, not only hidden in the app.'**
  String get notificationSettingsAgathaComputationHelp;

  /// No description provided for @notificationSettingsSuggestionTypesTitle.
  ///
  /// In en, this message translates to:
  /// **'Suggestion types'**
  String get notificationSettingsSuggestionTypesTitle;

  /// No description provided for @notificationSettingsSuggestionS1.
  ///
  /// In en, this message translates to:
  /// **'Missing recurring care'**
  String get notificationSettingsSuggestionS1;

  /// No description provided for @notificationSettingsSuggestionS2.
  ///
  /// In en, this message translates to:
  /// **'Weight trends'**
  String get notificationSettingsSuggestionS2;

  /// No description provided for @notificationSettingsSuggestionS3.
  ///
  /// In en, this message translates to:
  /// **'Repeated symptoms'**
  String get notificationSettingsSuggestionS3;

  /// No description provided for @notificationSettingsSuggestionS4.
  ///
  /// In en, this message translates to:
  /// **'Overdue patterns'**
  String get notificationSettingsSuggestionS4;

  /// No description provided for @notificationSettingsSuggestionS5.
  ///
  /// In en, this message translates to:
  /// **'Stale records'**
  String get notificationSettingsSuggestionS5;

  /// No description provided for @notificationSettingsSuggestionS6.
  ///
  /// In en, this message translates to:
  /// **'Care routines'**
  String get notificationSettingsSuggestionS6;

  /// No description provided for @notificationSettingsSuggestionS7.
  ///
  /// In en, this message translates to:
  /// **'Share coverage'**
  String get notificationSettingsSuggestionS7;

  /// No description provided for @notificationSettingsPushModeOff.
  ///
  /// In en, this message translates to:
  /// **'Off'**
  String get notificationSettingsPushModeOff;

  /// No description provided for @notificationSettingsPushModeWeekly.
  ///
  /// In en, this message translates to:
  /// **'Weekly'**
  String get notificationSettingsPushModeWeekly;

  /// No description provided for @notificationSettingsPushModeInstant.
  ///
  /// In en, this message translates to:
  /// **'Instant'**
  String get notificationSettingsPushModeInstant;

  /// No description provided for @notificationSettingsCareRemindersTitle.
  ///
  /// In en, this message translates to:
  /// **'Care reminders'**
  String get notificationSettingsCareRemindersTitle;

  /// No description provided for @notificationSettingsCareRemindersHelp.
  ///
  /// In en, this message translates to:
  /// **'Care reminders are not in your inbox. They use push, email, and local alerts via these settings.'**
  String get notificationSettingsCareRemindersHelp;

  /// No description provided for @notificationSettingsCareRemindersLink.
  ///
  /// In en, this message translates to:
  /// **'Care reminder settings'**
  String get notificationSettingsCareRemindersLink;

  /// No description provided for @notificationSettingsCareRemindersLinkHelp.
  ///
  /// In en, this message translates to:
  /// **'Push and email for health schedules (not shown in the inbox matrix).'**
  String get notificationSettingsCareRemindersLinkHelp;

  /// No description provided for @notificationSettingsOverdueHelp.
  ///
  /// In en, this message translates to:
  /// **'Get notified when health entries are overdue'**
  String get notificationSettingsOverdueHelp;

  /// No description provided for @notificationSettingsDueSoonHelp.
  ///
  /// In en, this message translates to:
  /// **'Get notified when health entries are coming up'**
  String get notificationSettingsDueSoonHelp;

  /// No description provided for @notificationSettingsCompletedHelp.
  ///
  /// In en, this message translates to:
  /// **'Get notified when health entries are completed'**
  String get notificationSettingsCompletedHelp;

  /// No description provided for @notificationSettingsEmailRemindersHelp.
  ///
  /// In en, this message translates to:
  /// **'Receive email reminders for upcoming health entries'**
  String get notificationSettingsEmailRemindersHelp;

  /// No description provided for @notificationSettingsMutedPetsHelp.
  ///
  /// In en, this message translates to:
  /// **'Muted pets skip suggestion generation and non-mandatory relationship push. Inbox rows still appear.'**
  String get notificationSettingsMutedPetsHelp;

  /// No description provided for @notificationSettingsNoPets.
  ///
  /// In en, this message translates to:
  /// **'No pets found.'**
  String get notificationSettingsNoPets;

  /// No description provided for @notificationSettingsPetMuted.
  ///
  /// In en, this message translates to:
  /// **'Muted'**
  String get notificationSettingsPetMuted;

  /// No description provided for @notificationSettingsPetActive.
  ///
  /// In en, this message translates to:
  /// **'Active'**
  String get notificationSettingsPetActive;

  /// No description provided for @notificationSettingsDecreaseDays.
  ///
  /// In en, this message translates to:
  /// **'Decrease reminder days'**
  String get notificationSettingsDecreaseDays;

  /// No description provided for @notificationSettingsIncreaseDays.
  ///
  /// In en, this message translates to:
  /// **'Increase reminder days'**
  String get notificationSettingsIncreaseDays;

  /// No description provided for @notificationActionNeeded.
  ///
  /// In en, this message translates to:
  /// **'Action needed'**
  String get notificationActionNeeded;

  /// No description provided for @pendingActionsUnavailableTitle.
  ///
  /// In en, this message translates to:
  /// **'No actions here'**
  String get pendingActionsUnavailableTitle;

  /// No description provided for @pendingActionsUnavailableBody.
  ///
  /// In en, this message translates to:
  /// **'Foster, adoption and custody approvals are no longer handled on this page. Open your inbox for people updates and Agatha suggestions.'**
  String get pendingActionsUnavailableBody;

  /// No description provided for @pendingActionsOpenInbox.
  ///
  /// In en, this message translates to:
  /// **'Open inbox'**
  String get pendingActionsOpenInbox;

  /// No description provided for @notificationRead.
  ///
  /// In en, this message translates to:
  /// **'Read'**
  String get notificationRead;

  /// No description provided for @notificationUnread.
  ///
  /// In en, this message translates to:
  /// **'Unread'**
  String get notificationUnread;

  /// No description provided for @notificationUrgent.
  ///
  /// In en, this message translates to:
  /// **'Urgent'**
  String get notificationUrgent;

  /// No description provided for @notificationInlineRetry.
  ///
  /// In en, this message translates to:
  /// **'Retry'**
  String get notificationInlineRetry;

  /// No description provided for @notificationInlineActionFailed.
  ///
  /// In en, this message translates to:
  /// **'Something went wrong. Try again.'**
  String get notificationInlineActionFailed;

  /// No description provided for @notificationAlreadyHandled.
  ///
  /// In en, this message translates to:
  /// **'Already handled'**
  String get notificationAlreadyHandled;

  /// No description provided for @notificationInlineUndo.
  ///
  /// In en, this message translates to:
  /// **'Undo'**
  String get notificationInlineUndo;

  /// No description provided for @notificationAccountThisWasMe.
  ///
  /// In en, this message translates to:
  /// **'This was me'**
  String get notificationAccountThisWasMe;

  /// No description provided for @notificationAccountSecureMyAccount.
  ///
  /// In en, this message translates to:
  /// **'Secure my account'**
  String get notificationAccountSecureMyAccount;

  /// No description provided for @secureAccountTitle.
  ///
  /// In en, this message translates to:
  /// **'Secure my account'**
  String get secureAccountTitle;

  /// No description provided for @secureAccountIntro.
  ///
  /// In en, this message translates to:
  /// **'We\'ll sign out your other devices, then you\'ll set a new password. This device stays signed in.'**
  String get secureAccountIntro;

  /// No description provided for @secureAccountSubmit.
  ///
  /// In en, this message translates to:
  /// **'Secure account'**
  String get secureAccountSubmit;

  /// No description provided for @secureAccountSuccess.
  ///
  /// In en, this message translates to:
  /// **'Your account is secured.'**
  String get secureAccountSuccess;

  /// No description provided for @accountTitle.
  ///
  /// In en, this message translates to:
  /// **'Account'**
  String get accountTitle;

  /// Sub-screen back affordance from Help or Subscription to the account hub.
  ///
  /// In en, this message translates to:
  /// **'Back to account'**
  String get backToAccount;

  /// No description provided for @accountProfileSection.
  ///
  /// In en, this message translates to:
  /// **'Profile'**
  String get accountProfileSection;

  /// No description provided for @accountPreferencesSection.
  ///
  /// In en, this message translates to:
  /// **'Preferences'**
  String get accountPreferencesSection;

  /// No description provided for @accountSupportSection.
  ///
  /// In en, this message translates to:
  /// **'Support'**
  String get accountSupportSection;

  /// No description provided for @accountActionsSection.
  ///
  /// In en, this message translates to:
  /// **'Account actions'**
  String get accountActionsSection;

  /// No description provided for @accountOrgSettingsTitle.
  ///
  /// In en, this message translates to:
  /// **'Organisation settings'**
  String get accountOrgSettingsTitle;

  /// No description provided for @accountOrgSettingsEmpty.
  ///
  /// In en, this message translates to:
  /// **'You are not a member of any organisation yet.'**
  String get accountOrgSettingsEmpty;

  /// No description provided for @accountOrgPrivacySection.
  ///
  /// In en, this message translates to:
  /// **'Privacy in this organisation'**
  String get accountOrgPrivacySection;

  /// No description provided for @accountOrgPrivacySaved.
  ///
  /// In en, this message translates to:
  /// **'Privacy settings saved'**
  String get accountOrgPrivacySaved;

  /// No description provided for @accountOrgLeaveSection.
  ///
  /// In en, this message translates to:
  /// **'Leave organisation'**
  String get accountOrgLeaveSection;

  /// No description provided for @accountOrgLeaveSubtitle.
  ///
  /// In en, this message translates to:
  /// **'Remove your membership from this organisation.'**
  String get accountOrgLeaveSubtitle;

  /// No description provided for @accountOrgCardVisibilityLabel.
  ///
  /// In en, this message translates to:
  /// **'Who can see your directory card'**
  String get accountOrgCardVisibilityLabel;

  /// No description provided for @accountOrgPhoneVisibilityLabel.
  ///
  /// In en, this message translates to:
  /// **'Who can see your phone number'**
  String get accountOrgPhoneVisibilityLabel;

  /// No description provided for @accountOrgEmailVisibilityLabel.
  ///
  /// In en, this message translates to:
  /// **'Who can see your email address'**
  String get accountOrgEmailVisibilityLabel;

  /// No description provided for @accountOrgAddressVisibilityLabel.
  ///
  /// In en, this message translates to:
  /// **'Who can see your address'**
  String get accountOrgAddressVisibilityLabel;

  /// No description provided for @accountOrgCardVisibilityAll.
  ///
  /// In en, this message translates to:
  /// **'Everyone in the organisation'**
  String get accountOrgCardVisibilityAll;

  /// No description provided for @accountOrgCardVisibilityAdmins.
  ///
  /// In en, this message translates to:
  /// **'Admins only'**
  String get accountOrgCardVisibilityAdmins;

  /// No description provided for @accountOrgCardVisibilityNamed.
  ///
  /// In en, this message translates to:
  /// **'Named people only'**
  String get accountOrgCardVisibilityNamed;

  /// No description provided for @accountOrgContactVisibilityAdmins.
  ///
  /// In en, this message translates to:
  /// **'Admins only'**
  String get accountOrgContactVisibilityAdmins;

  /// No description provided for @accountOrgContactVisibilityAdminsAndFosterManagers.
  ///
  /// In en, this message translates to:
  /// **'Admins and foster managers'**
  String get accountOrgContactVisibilityAdminsAndFosterManagers;

  /// No description provided for @accountOrgContactVisibilityAdminsOrNamed.
  ///
  /// In en, this message translates to:
  /// **'Admins or named people'**
  String get accountOrgContactVisibilityAdminsOrNamed;

  /// No description provided for @accountOrgContactVisibilityNamed.
  ///
  /// In en, this message translates to:
  /// **'Named people only'**
  String get accountOrgContactVisibilityNamed;

  /// No description provided for @accountOrgAddressVisibilityAdminsOrNamed.
  ///
  /// In en, this message translates to:
  /// **'Admins or named people'**
  String get accountOrgAddressVisibilityAdminsOrNamed;

  /// No description provided for @accountOrgAddressVisibilityAdmins.
  ///
  /// In en, this message translates to:
  /// **'Admins only'**
  String get accountOrgAddressVisibilityAdmins;

  /// No description provided for @accountOrgAddressVisibilityNamed.
  ///
  /// In en, this message translates to:
  /// **'Named people only'**
  String get accountOrgAddressVisibilityNamed;

  /// No description provided for @accountOrgAddressVisibilityHidden.
  ///
  /// In en, this message translates to:
  /// **'Hidden'**
  String get accountOrgAddressVisibilityHidden;

  /// No description provided for @accountOrgNamedGrantsTitle.
  ///
  /// In en, this message translates to:
  /// **'Named people'**
  String get accountOrgNamedGrantsTitle;

  /// No description provided for @accountOrgNamedCardLabel.
  ///
  /// In en, this message translates to:
  /// **'Can see your card'**
  String get accountOrgNamedCardLabel;

  /// No description provided for @accountOrgNamedPhoneLabel.
  ///
  /// In en, this message translates to:
  /// **'Can see your phone'**
  String get accountOrgNamedPhoneLabel;

  /// No description provided for @accountOrgNamedEmailLabel.
  ///
  /// In en, this message translates to:
  /// **'Can see your email'**
  String get accountOrgNamedEmailLabel;

  /// No description provided for @accountOrgNamedAddressLabel.
  ///
  /// In en, this message translates to:
  /// **'Can see your address'**
  String get accountOrgNamedAddressLabel;

  /// No description provided for @adminContactsTitle.
  ///
  /// In en, this message translates to:
  /// **'Admin contacts'**
  String get adminContactsTitle;

  /// No description provided for @orgPersonProfileTitle.
  ///
  /// In en, this message translates to:
  /// **'{name} - Profile'**
  String orgPersonProfileTitle(String name);

  /// No description provided for @adminContactsDescription.
  ///
  /// In en, this message translates to:
  /// **'Internal directory of organisation admins. Tap a tile to open their profile.'**
  String get adminContactsDescription;

  /// No description provided for @adminContactsEmpty.
  ///
  /// In en, this message translates to:
  /// **'No admin contacts yet.'**
  String get adminContactsEmpty;

  /// No description provided for @adminContactsYourCard.
  ///
  /// In en, this message translates to:
  /// **'Your card'**
  String get adminContactsYourCard;

  /// No description provided for @adminContactsAddAdmin.
  ///
  /// In en, this message translates to:
  /// **'Add admin'**
  String get adminContactsAddAdmin;

  /// No description provided for @adminContactsCall.
  ///
  /// In en, this message translates to:
  /// **'Call'**
  String get adminContactsCall;

  /// No description provided for @adminContactsMessage.
  ///
  /// In en, this message translates to:
  /// **'Message'**
  String get adminContactsMessage;

  /// No description provided for @adminContactsMoreOptions.
  ///
  /// In en, this message translates to:
  /// **'More options'**
  String get adminContactsMoreOptions;

  /// No description provided for @adminContactsSelfPrefsTitle.
  ///
  /// In en, this message translates to:
  /// **'Your visibility preferences'**
  String get adminContactsSelfPrefsTitle;

  /// No description provided for @adminContactsSelfPrefsStubNote.
  ///
  /// In en, this message translates to:
  /// **'Saved locally until org-scoped notification preferences are available.'**
  String get adminContactsSelfPrefsStubNote;

  /// No description provided for @adminContactsPhoneVisibilityLabel.
  ///
  /// In en, this message translates to:
  /// **'Who can see your phone number'**
  String get adminContactsPhoneVisibilityLabel;

  /// No description provided for @adminContactsPhoneVisibilityFosters.
  ///
  /// In en, this message translates to:
  /// **'Fosters'**
  String get adminContactsPhoneVisibilityFosters;

  /// No description provided for @adminContactsPhoneVisibilityAdmins.
  ///
  /// In en, this message translates to:
  /// **'Admins'**
  String get adminContactsPhoneVisibilityAdmins;

  /// No description provided for @adminContactsPhoneVisibilityAll.
  ///
  /// In en, this message translates to:
  /// **'Everyone in the organisation'**
  String get adminContactsPhoneVisibilityAll;

  /// No description provided for @adminContactsPhoneVisibilityNobody.
  ///
  /// In en, this message translates to:
  /// **'Nobody'**
  String get adminContactsPhoneVisibilityNobody;

  /// No description provided for @adminContactsMessageChannelLabel.
  ///
  /// In en, this message translates to:
  /// **'Message notifications'**
  String get adminContactsMessageChannelLabel;

  /// No description provided for @adminContactsMessageChannelInApp.
  ///
  /// In en, this message translates to:
  /// **'In app'**
  String get adminContactsMessageChannelInApp;

  /// No description provided for @adminContactsMessageChannelEmail.
  ///
  /// In en, this message translates to:
  /// **'Email'**
  String get adminContactsMessageChannelEmail;

  /// No description provided for @adminContactsMessageChannelBoth.
  ///
  /// In en, this message translates to:
  /// **'In app and email'**
  String get adminContactsMessageChannelBoth;

  /// No description provided for @adminContactsSelfCardSemantics.
  ///
  /// In en, this message translates to:
  /// **'Your admin contact card, {name}'**
  String adminContactsSelfCardSemantics(String name);

  /// No description provided for @adminContactsCardSemantics.
  ///
  /// In en, this message translates to:
  /// **'Admin contact {name}, {role}'**
  String adminContactsCardSemantics(String name, String role);

  /// No description provided for @adminContactsRemoveConfirm.
  ///
  /// In en, this message translates to:
  /// **'Remove {name} from this organisation?'**
  String adminContactsRemoveConfirm(String name);

  /// No description provided for @adminContactsRemoved.
  ///
  /// In en, this message translates to:
  /// **'{name} was removed'**
  String adminContactsRemoved(String name);

  /// No description provided for @orgDashboardIntro.
  ///
  /// In en, this message translates to:
  /// **'Choose a section to manage your organisation.'**
  String get orgDashboardIntro;

  /// No description provided for @orgDashboardPetsSubtitle.
  ///
  /// In en, this message translates to:
  /// **'Browse pets, tabs, and care filters.'**
  String get orgDashboardPetsSubtitle;

  /// No description provided for @orgDashboardConnectionsSubtitle.
  ///
  /// In en, this message translates to:
  /// **'Manage links with other organisations.'**
  String get orgDashboardConnectionsSubtitle;

  /// No description provided for @orgProfileFosteringSessionsTitle.
  ///
  /// In en, this message translates to:
  /// **'Fostering sessions'**
  String get orgProfileFosteringSessionsTitle;

  /// No description provided for @orgFosteringSessionsListTitle.
  ///
  /// In en, this message translates to:
  /// **'Fostering sessions'**
  String get orgFosteringSessionsListTitle;

  /// No description provided for @orgFosteringSessionsManage.
  ///
  /// In en, this message translates to:
  /// **'Manage sessions'**
  String get orgFosteringSessionsManage;

  /// No description provided for @orgFosteringSessionsEmpty.
  ///
  /// In en, this message translates to:
  /// **'No fostering sessions match this view'**
  String get orgFosteringSessionsEmpty;

  /// No description provided for @fosteringSessionDerivedNearlyFinished.
  ///
  /// In en, this message translates to:
  /// **'Nearly finished'**
  String get fosteringSessionDerivedNearlyFinished;

  /// No description provided for @orgDashboardEditSubtitle.
  ///
  /// In en, this message translates to:
  /// **'Update organisation details and branding.'**
  String get orgDashboardEditSubtitle;

  /// No description provided for @orgPresentationTitle.
  ///
  /// In en, this message translates to:
  /// **'Organisation presentation'**
  String get orgPresentationTitle;

  /// No description provided for @orgPresentationSubtitle.
  ///
  /// In en, this message translates to:
  /// **'Public-facing identity, legal details, and contact information.'**
  String get orgPresentationSubtitle;

  /// No description provided for @orgPresentationContactTitle.
  ///
  /// In en, this message translates to:
  /// **'Contact'**
  String get orgPresentationContactTitle;

  /// No description provided for @orgPresentationLegalTitle.
  ///
  /// In en, this message translates to:
  /// **'Legal information'**
  String get orgPresentationLegalTitle;

  /// No description provided for @orgLegalIdentifierRna.
  ///
  /// In en, this message translates to:
  /// **'RNA'**
  String get orgLegalIdentifierRna;

  /// No description provided for @orgLegalIdentifierSiren.
  ///
  /// In en, this message translates to:
  /// **'SIREN'**
  String get orgLegalIdentifierSiren;

  /// No description provided for @orgLegalIdentifierSiret.
  ///
  /// In en, this message translates to:
  /// **'SIRET'**
  String get orgLegalIdentifierSiret;

  /// No description provided for @orgLegalDocumentsTitle.
  ///
  /// In en, this message translates to:
  /// **'Legal & documents'**
  String get orgLegalDocumentsTitle;

  /// No description provided for @orgLegalDocumentsSubtitle.
  ///
  /// In en, this message translates to:
  /// **'Read and download public organisation documents.'**
  String get orgLegalDocumentsSubtitle;

  /// No description provided for @orgLegalDocumentsIntro.
  ///
  /// In en, this message translates to:
  /// **'These documents are published by your organisation for members to read and download.'**
  String get orgLegalDocumentsIntro;

  /// No description provided for @orgLegalDocumentsEmpty.
  ///
  /// In en, this message translates to:
  /// **'No public documents are available yet.'**
  String get orgLegalDocumentsEmpty;

  /// No description provided for @orgLegalDocumentsTypeSession.
  ///
  /// In en, this message translates to:
  /// **'Session documents'**
  String get orgLegalDocumentsTypeSession;

  /// No description provided for @orgLegalDocumentsTypeAdoption.
  ///
  /// In en, this message translates to:
  /// **'Adoption documents'**
  String get orgLegalDocumentsTypeAdoption;

  /// No description provided for @orgLegalDocumentsDownload.
  ///
  /// In en, this message translates to:
  /// **'Download {title}'**
  String orgLegalDocumentsDownload(String title);

  /// No description provided for @orgLegalDocumentsDownloaded.
  ///
  /// In en, this message translates to:
  /// **'Downloaded {title}'**
  String orgLegalDocumentsDownloaded(String title);

  /// No description provided for @orgCustomisationsTitle.
  ///
  /// In en, this message translates to:
  /// **'Organisation Administration'**
  String get orgCustomisationsTitle;

  /// No description provided for @orgCustomisationsIntro.
  ///
  /// In en, this message translates to:
  /// **'Configure templates and delegate permissions for this organisation.'**
  String get orgCustomisationsIntro;

  /// No description provided for @orgCustomisationsTemplatesTitle.
  ///
  /// In en, this message translates to:
  /// **'Document templates'**
  String get orgCustomisationsTemplatesTitle;

  /// No description provided for @orgCustomisationsTemplatesSubtitle.
  ///
  /// In en, this message translates to:
  /// **'Session checklists and adoption milestone templates.'**
  String get orgCustomisationsTemplatesSubtitle;

  /// No description provided for @orgCustomisationsRolesTitle.
  ///
  /// In en, this message translates to:
  /// **'Roles & permissions'**
  String get orgCustomisationsRolesTitle;

  /// No description provided for @orgCustomisationsRolesSubtitle.
  ///
  /// In en, this message translates to:
  /// **'Apply bundle presets, manage overrides, and review the audit log.'**
  String get orgCustomisationsRolesSubtitle;

  /// No description provided for @orgCustomisationsBundleDefaultsTitle.
  ///
  /// In en, this message translates to:
  /// **'Default permission sets'**
  String get orgCustomisationsBundleDefaultsTitle;

  /// No description provided for @orgCustomisationsBundleDefaultsSubtitle.
  ///
  /// In en, this message translates to:
  /// **'Configure which permissions each role tier receives by default.'**
  String get orgCustomisationsBundleDefaultsSubtitle;

  /// No description provided for @orgDocumentTemplatesIntro.
  ///
  /// In en, this message translates to:
  /// **'Templates used for fostering sessions, adoption journeys, and foster invitation emails.'**
  String get orgDocumentTemplatesIntro;

  /// No description provided for @orgEmailTemplatesSection.
  ///
  /// In en, this message translates to:
  /// **'Email templates'**
  String get orgEmailTemplatesSection;

  /// No description provided for @orgDocumentTemplatesEmpty.
  ///
  /// In en, this message translates to:
  /// **'No document templates are configured yet.'**
  String get orgDocumentTemplatesEmpty;

  /// No description provided for @orgRolesPermissionsIntro.
  ///
  /// In en, this message translates to:
  /// **'Select a member, apply a bundle preset, then fine-tune individual permissions.'**
  String get orgRolesPermissionsIntro;

  /// No description provided for @orgRolesPermissionsMemberLabel.
  ///
  /// In en, this message translates to:
  /// **'Member'**
  String get orgRolesPermissionsMemberLabel;

  /// No description provided for @orgRolesPermissionsSelectMember.
  ///
  /// In en, this message translates to:
  /// **'Select a member to view permissions.'**
  String get orgRolesPermissionsSelectMember;

  /// No description provided for @orgRolesPermissionsEffectiveTitle.
  ///
  /// In en, this message translates to:
  /// **'Effective permissions'**
  String get orgRolesPermissionsEffectiveTitle;

  /// No description provided for @orgRolesPermissionsNone.
  ///
  /// In en, this message translates to:
  /// **'No permissions granted.'**
  String get orgRolesPermissionsNone;

  /// No description provided for @orgRolesPermissionsRoleDefault.
  ///
  /// In en, this message translates to:
  /// **'Granted by role'**
  String get orgRolesPermissionsRoleDefault;

  /// No description provided for @orgRolesPermissionsOverrideActive.
  ///
  /// In en, this message translates to:
  /// **'Individual override'**
  String get orgRolesPermissionsOverrideActive;

  /// No description provided for @orgRolesPermissionsAuditTitle.
  ///
  /// In en, this message translates to:
  /// **'Audit log'**
  String get orgRolesPermissionsAuditTitle;

  /// No description provided for @orgRolesPermissionsAuditEmpty.
  ///
  /// In en, this message translates to:
  /// **'No audit events recorded yet.'**
  String get orgRolesPermissionsAuditEmpty;

  /// No description provided for @orgRolesPermissionsApplyBundle.
  ///
  /// In en, this message translates to:
  /// **'Apply {name}'**
  String orgRolesPermissionsApplyBundle(String name);

  /// No description provided for @orgRolesPermissionsBundleApplied.
  ///
  /// In en, this message translates to:
  /// **'{name} bundle applied'**
  String orgRolesPermissionsBundleApplied(String name);

  /// No description provided for @orgRolesPermissionsSelectedPeople.
  ///
  /// In en, this message translates to:
  /// **'Selected people'**
  String get orgRolesPermissionsSelectedPeople;

  /// No description provided for @orgRolesPermissionsAddMember.
  ///
  /// In en, this message translates to:
  /// **'Search to add members'**
  String get orgRolesPermissionsAddMember;

  /// No description provided for @orgRolesPermissionsApplyRolePreset.
  ///
  /// In en, this message translates to:
  /// **'Apply {role}'**
  String orgRolesPermissionsApplyRolePreset(String role);

  /// No description provided for @orgRolesPermissionsPresetConfirmTitle.
  ///
  /// In en, this message translates to:
  /// **'Apply {role} permissions?'**
  String orgRolesPermissionsPresetConfirmTitle(String role);

  /// No description provided for @orgRolesPermissionsPresetConfirmBody.
  ///
  /// In en, this message translates to:
  /// **'This will stage permission changes for all selected people. Extra individual grants outside the {role} tier will be removed. Changes are not saved until you tap Save.'**
  String orgRolesPermissionsPresetConfirmBody(String role);

  /// No description provided for @orgRolesPermissionsDetailedTitle.
  ///
  /// In en, this message translates to:
  /// **'Detailed permissions'**
  String get orgRolesPermissionsDetailedTitle;

  /// No description provided for @orgRolesPermissionsPendingChange.
  ///
  /// In en, this message translates to:
  /// **'Pending change'**
  String get orgRolesPermissionsPendingChange;

  /// No description provided for @orgRolesPermissionsSave.
  ///
  /// In en, this message translates to:
  /// **'Save changes'**
  String get orgRolesPermissionsSave;

  /// No description provided for @orgRolesPermissionsSaved.
  ///
  /// In en, this message translates to:
  /// **'Permission changes saved'**
  String get orgRolesPermissionsSaved;

  /// No description provided for @orgRolesPermissionsUnsavedTitle.
  ///
  /// In en, this message translates to:
  /// **'Discard unsaved changes?'**
  String get orgRolesPermissionsUnsavedTitle;

  /// No description provided for @orgRolesPermissionsUnsavedBody.
  ///
  /// In en, this message translates to:
  /// **'You have unsaved permission changes. Leave without saving?'**
  String get orgRolesPermissionsUnsavedBody;

  /// No description provided for @orgRolesPermissionsDiscard.
  ///
  /// In en, this message translates to:
  /// **'Discard'**
  String get orgRolesPermissionsDiscard;

  /// No description provided for @orgRolesPermissionsStay.
  ///
  /// In en, this message translates to:
  /// **'Keep editing'**
  String get orgRolesPermissionsStay;

  /// No description provided for @orgRolesPermissionsSelectPeople.
  ///
  /// In en, this message translates to:
  /// **'Select at least one person to edit permissions.'**
  String get orgRolesPermissionsSelectPeople;

  /// No description provided for @orgPermissionManageFosters.
  ///
  /// In en, this message translates to:
  /// **'Manage fosters'**
  String get orgPermissionManageFosters;

  /// No description provided for @orgPermissionManagePets.
  ///
  /// In en, this message translates to:
  /// **'Manage pets'**
  String get orgPermissionManagePets;

  /// No description provided for @orgPermissionManageMembers.
  ///
  /// In en, this message translates to:
  /// **'Manage members'**
  String get orgPermissionManageMembers;

  /// No description provided for @orgPermissionManageDocumentTemplates.
  ///
  /// In en, this message translates to:
  /// **'Manage document templates'**
  String get orgPermissionManageDocumentTemplates;

  /// No description provided for @orgPermissionManagePermissions.
  ///
  /// In en, this message translates to:
  /// **'Manage permissions'**
  String get orgPermissionManagePermissions;

  /// No description provided for @orgPermissionBundleFosterAdmin.
  ///
  /// In en, this message translates to:
  /// **'Foster Admin'**
  String get orgPermissionBundleFosterAdmin;

  /// No description provided for @orgPermissionBundlePetAdmin.
  ///
  /// In en, this message translates to:
  /// **'Pet Admin'**
  String get orgPermissionBundlePetAdmin;

  /// No description provided for @orgPermissionBundleTeamAdmin.
  ///
  /// In en, this message translates to:
  /// **'Team Admin'**
  String get orgPermissionBundleTeamAdmin;

  /// No description provided for @orgRoleDefaultsTitle.
  ///
  /// In en, this message translates to:
  /// **'Default permission sets'**
  String get orgRoleDefaultsTitle;

  /// No description provided for @orgRoleDefaultsIntro.
  ///
  /// In en, this message translates to:
  /// **'Choose which role tier to adjust. Changes apply organisation-wide when saved.'**
  String get orgRoleDefaultsIntro;

  /// No description provided for @orgRoleDefaultsTierPrompt.
  ///
  /// In en, this message translates to:
  /// **'Which role tier do you want to adjust?'**
  String get orgRoleDefaultsTierPrompt;

  /// No description provided for @orgRoleDefaultsTierAssociate.
  ///
  /// In en, this message translates to:
  /// **'Associate'**
  String get orgRoleDefaultsTierAssociate;

  /// No description provided for @orgRoleDefaultsTierAdmin.
  ///
  /// In en, this message translates to:
  /// **'Admin'**
  String get orgRoleDefaultsTierAdmin;

  /// No description provided for @orgRoleDefaultsTierSuperAdmin.
  ///
  /// In en, this message translates to:
  /// **'Super Admin'**
  String get orgRoleDefaultsTierSuperAdmin;

  /// No description provided for @orgRoleDefaultsReadOnlyHint.
  ///
  /// In en, this message translates to:
  /// **'Super Admin defaults come from the platform baseline and cannot be changed per organisation.'**
  String get orgRoleDefaultsReadOnlyHint;

  /// No description provided for @orgRoleDefaultsSave.
  ///
  /// In en, this message translates to:
  /// **'Save defaults'**
  String get orgRoleDefaultsSave;

  /// No description provided for @orgRoleDefaultsSaved.
  ///
  /// In en, this message translates to:
  /// **'Default permissions updated for {tier}'**
  String orgRoleDefaultsSaved(String tier);

  /// No description provided for @orgRoleDefaultsConfirmTitle.
  ///
  /// In en, this message translates to:
  /// **'Apply organisation-wide?'**
  String get orgRoleDefaultsConfirmTitle;

  /// No description provided for @orgRoleDefaultsConfirmBody.
  ///
  /// In en, this message translates to:
  /// **'Saving will update default permissions for every {tier} in this organisation. People with extra individual grants may need manual review.'**
  String orgRoleDefaultsConfirmBody(String tier);

  /// No description provided for @orgRoleDefaultsUnsavedTitle.
  ///
  /// In en, this message translates to:
  /// **'Discard changes?'**
  String get orgRoleDefaultsUnsavedTitle;

  /// No description provided for @orgRoleDefaultsUnsavedBody.
  ///
  /// In en, this message translates to:
  /// **'You have unsaved permission changes for this role tier.'**
  String get orgRoleDefaultsUnsavedBody;

  /// No description provided for @orgRoleDefaultsDiscard.
  ///
  /// In en, this message translates to:
  /// **'Discard'**
  String get orgRoleDefaultsDiscard;

  /// No description provided for @orgRoleDefaultsOtherPermissions.
  ///
  /// In en, this message translates to:
  /// **'Other permissions'**
  String get orgRoleDefaultsOtherPermissions;

  /// No description provided for @dueEventRowOpenLabel.
  ///
  /// In en, this message translates to:
  /// **'View {name} for {petName}'**
  String dueEventRowOpenLabel(String name, String petName);

  /// No description provided for @dueEventRowViewLabel.
  ///
  /// In en, this message translates to:
  /// **'View {name} for {petName}'**
  String dueEventRowViewLabel(String name, String petName);

  /// No description provided for @dueEventRowViewPetContextLabel.
  ///
  /// In en, this message translates to:
  /// **'View {name}'**
  String dueEventRowViewPetContextLabel(String name);

  /// No description provided for @dueEventRowUndoLabel.
  ///
  /// In en, this message translates to:
  /// **'Undo completion of {name}'**
  String dueEventRowUndoLabel(String name);

  /// No description provided for @urgencyOverdue.
  ///
  /// In en, this message translates to:
  /// **'Overdue'**
  String get urgencyOverdue;

  /// No description provided for @urgencyDueToday.
  ///
  /// In en, this message translates to:
  /// **'Due today'**
  String get urgencyDueToday;

  /// No description provided for @urgencyDueDate.
  ///
  /// In en, this message translates to:
  /// **'Due {date}'**
  String urgencyDueDate(String date);

  /// No description provided for @occurrenceDateAtTime.
  ///
  /// In en, this message translates to:
  /// **'{date} at {time}'**
  String occurrenceDateAtTime(String date, String time);

  /// No description provided for @careDateScreenTitle.
  ///
  /// In en, this message translates to:
  /// **'Care date'**
  String get careDateScreenTitle;

  /// No description provided for @occurrenceThisDateTitle.
  ///
  /// In en, this message translates to:
  /// **'This date'**
  String get occurrenceThisDateTitle;

  /// No description provided for @occurrenceCompletionDateLabel.
  ///
  /// In en, this message translates to:
  /// **'Completion date'**
  String get occurrenceCompletionDateLabel;

  /// No description provided for @occurrenceScheduledTimeLabel.
  ///
  /// In en, this message translates to:
  /// **'Scheduled time'**
  String get occurrenceScheduledTimeLabel;

  /// No description provided for @occurrenceDaysOverdue.
  ///
  /// In en, this message translates to:
  /// **'{count, plural, =1{1 day overdue} other{{count} days overdue}}'**
  String occurrenceDaysOverdue(int count);

  /// No description provided for @occurrenceNextOpenDate.
  ///
  /// In en, this message translates to:
  /// **'Next open date'**
  String get occurrenceNextOpenDate;

  /// No description provided for @occurrenceNeighborsTitle.
  ///
  /// In en, this message translates to:
  /// **'Other dates'**
  String get occurrenceNeighborsTitle;

  /// No description provided for @occurrenceNeighborPreviousLabel.
  ///
  /// In en, this message translates to:
  /// **'Previous'**
  String get occurrenceNeighborPreviousLabel;

  /// No description provided for @occurrenceNeighborNextLabel.
  ///
  /// In en, this message translates to:
  /// **'Next'**
  String get occurrenceNeighborNextLabel;

  /// No description provided for @occurrenceNeighborNonePrevious.
  ///
  /// In en, this message translates to:
  /// **'No earlier date'**
  String get occurrenceNeighborNonePrevious;

  /// No description provided for @occurrenceNeighborNoneNext.
  ///
  /// In en, this message translates to:
  /// **'No later date'**
  String get occurrenceNeighborNoneNext;

  /// No description provided for @occurrenceViewNext.
  ///
  /// In en, this message translates to:
  /// **'View'**
  String get occurrenceViewNext;

  /// No description provided for @occurrenceOpenCareDetails.
  ///
  /// In en, this message translates to:
  /// **'View care details'**
  String get occurrenceOpenCareDetails;

  /// No description provided for @occurrenceDueLabel.
  ///
  /// In en, this message translates to:
  /// **'Due'**
  String get occurrenceDueLabel;

  /// No description provided for @occurrenceRecordedAttribution.
  ///
  /// In en, this message translates to:
  /// **'Recorded {date} at {time} by {user}'**
  String occurrenceRecordedAttribution(String date, String time, String user);

  /// No description provided for @occurrenceOtherOpenDatesHint.
  ///
  /// In en, this message translates to:
  /// **'Other open dates are on this care item.'**
  String get occurrenceOtherOpenDatesHint;

  /// No description provided for @occurrenceScheduleRecurring.
  ///
  /// In en, this message translates to:
  /// **'Recurring care'**
  String get occurrenceScheduleRecurring;

  /// No description provided for @occurrenceSchedulePlannedDate.
  ///
  /// In en, this message translates to:
  /// **'Planned date'**
  String get occurrenceSchedulePlannedDate;

  /// No description provided for @occurrenceReschedule.
  ///
  /// In en, this message translates to:
  /// **'Reschedule'**
  String get occurrenceReschedule;

  /// No description provided for @occurrenceStatusSectionTitle.
  ///
  /// In en, this message translates to:
  /// **'Status'**
  String get occurrenceStatusSectionTitle;

  /// No description provided for @occurrenceActionsSectionTitle.
  ///
  /// In en, this message translates to:
  /// **'Actions'**
  String get occurrenceActionsSectionTitle;

  /// No description provided for @occurrenceAwaySectionTitle.
  ///
  /// In en, this message translates to:
  /// **'Away'**
  String get occurrenceAwaySectionTitle;

  /// No description provided for @occurrenceAwayPresenceAway.
  ///
  /// In en, this message translates to:
  /// **'You\'ll be away'**
  String get occurrenceAwayPresenceAway;

  /// No description provided for @occurrenceAwayKeepScopeExplainer.
  ///
  /// In en, this message translates to:
  /// **'Keeping this date applies to all dates for this care while you\'re away.'**
  String get occurrenceAwayKeepScopeExplainer;

  /// No description provided for @careCoverPlanResolved.
  ///
  /// In en, this message translates to:
  /// **'In cover plan'**
  String get careCoverPlanResolved;

  /// No description provided for @careCoverPlanResolvedNamed.
  ///
  /// In en, this message translates to:
  /// **'In {name}\'s cover plan'**
  String careCoverPlanResolvedNamed(String name);

  /// No description provided for @occurrenceCareFinishedNoReopen.
  ///
  /// In en, this message translates to:
  /// **'This care is finished.'**
  String get occurrenceCareFinishedNoReopen;

  /// No description provided for @occurrenceZoneComingUp.
  ///
  /// In en, this message translates to:
  /// **'Coming up'**
  String get occurrenceZoneComingUp;

  /// No description provided for @completedEventSemanticLabel.
  ///
  /// In en, this message translates to:
  /// **'{name}, completed, for {petName}'**
  String completedEventSemanticLabel(String name, String petName);

  /// No description provided for @careCompletionFailed.
  ///
  /// In en, this message translates to:
  /// **'Could not mark this care item as done. Try again.'**
  String get careCompletionFailed;

  /// No description provided for @careWhenWasThisDoneTitle.
  ///
  /// In en, this message translates to:
  /// **'When was this done?'**
  String get careWhenWasThisDoneTitle;

  /// No description provided for @careCompletedToday.
  ///
  /// In en, this message translates to:
  /// **'Today'**
  String get careCompletedToday;

  /// No description provided for @careCompletedOnScheduledDate.
  ///
  /// In en, this message translates to:
  /// **'On the scheduled date ({date})'**
  String careCompletedOnScheduledDate(String date);

  /// No description provided for @careChooseCompletionDate.
  ///
  /// In en, this message translates to:
  /// **'Choose another date'**
  String get careChooseCompletionDate;

  /// No description provided for @careCategoryBlockProductDoseTitle.
  ///
  /// In en, this message translates to:
  /// **'Product and amount'**
  String get careCategoryBlockProductDoseTitle;

  /// No description provided for @careCategoryBlockAddProductDose.
  ///
  /// In en, this message translates to:
  /// **'Add product details'**
  String get careCategoryBlockAddProductDose;

  /// No description provided for @careCategoryBlockProductName.
  ///
  /// In en, this message translates to:
  /// **'Product name'**
  String get careCategoryBlockProductName;

  /// No description provided for @careCategoryBlockForm.
  ///
  /// In en, this message translates to:
  /// **'Form'**
  String get careCategoryBlockForm;

  /// No description provided for @careCategoryBlockStrength.
  ///
  /// In en, this message translates to:
  /// **'Strength'**
  String get careCategoryBlockStrength;

  /// No description provided for @careCategoryBlockDoseAmount.
  ///
  /// In en, this message translates to:
  /// **'Amount'**
  String get careCategoryBlockDoseAmount;

  /// No description provided for @careCategoryBlockDoseUnit.
  ///
  /// In en, this message translates to:
  /// **'Unit'**
  String get careCategoryBlockDoseUnit;

  /// No description provided for @careCategoryBlockRouteMethod.
  ///
  /// In en, this message translates to:
  /// **'Route or method'**
  String get careCategoryBlockRouteMethod;

  /// No description provided for @careCategoryBlockVisitTitle.
  ///
  /// In en, this message translates to:
  /// **'Visit'**
  String get careCategoryBlockVisitTitle;

  /// No description provided for @careCategoryBlockAddVisit.
  ///
  /// In en, this message translates to:
  /// **'Add visit details'**
  String get careCategoryBlockAddVisit;

  /// No description provided for @careCategoryBlockQuestionsToAsk.
  ///
  /// In en, this message translates to:
  /// **'Questions to ask'**
  String get careCategoryBlockQuestionsToAsk;

  /// No description provided for @careCategoryBlockWeightTargetTitle.
  ///
  /// In en, this message translates to:
  /// **'Weight target'**
  String get careCategoryBlockWeightTargetTitle;

  /// No description provided for @careCategoryBlockWeightTargetFromPet.
  ///
  /// In en, this message translates to:
  /// **'Uses {petName}\'s reference weight from their profile'**
  String careCategoryBlockWeightTargetFromPet(String petName);

  /// No description provided for @careProviderLabel.
  ///
  /// In en, this message translates to:
  /// **'Provider'**
  String get careProviderLabel;

  /// No description provided for @careProviderChooseContact.
  ///
  /// In en, this message translates to:
  /// **'Choose a contact'**
  String get careProviderChooseContact;

  /// No description provided for @careProviderUseTypedName.
  ///
  /// In en, this message translates to:
  /// **'Enter a name instead'**
  String get careProviderUseTypedName;

  /// No description provided for @careProviderTypedName.
  ///
  /// In en, this message translates to:
  /// **'Provider name'**
  String get careProviderTypedName;

  /// No description provided for @careProviderContactsUnavailable.
  ///
  /// In en, this message translates to:
  /// **'Contacts could not be loaded'**
  String get careProviderContactsUnavailable;

  /// No description provided for @careContextAwayEntryTitle.
  ///
  /// In en, this message translates to:
  /// **'I\'ll be away'**
  String get careContextAwayEntryTitle;

  /// No description provided for @careContextAwayEntryBody.
  ///
  /// In en, this message translates to:
  /// **'Preview care scheduled while you\'re away.'**
  String get careContextAwayEntryBody;

  /// No description provided for @awayPlanningTileCarerNone.
  ///
  /// In en, this message translates to:
  /// **'Choose who will care for your pets.'**
  String get awayPlanningTileCarerNone;

  /// No description provided for @awayPlanningTileCarerSome.
  ///
  /// In en, this message translates to:
  /// **'Some pets still need a carer assigned.'**
  String get awayPlanningTileCarerSome;

  /// No description provided for @careContextAwayFlowTitle.
  ///
  /// In en, this message translates to:
  /// **'Away planning'**
  String get careContextAwayFlowTitle;

  /// No description provided for @awayPlanningEyebrow.
  ///
  /// In en, this message translates to:
  /// **'Away planning'**
  String get awayPlanningEyebrow;

  /// No description provided for @careContextAwayDatesStepTitle.
  ///
  /// In en, this message translates to:
  /// **'When are you away?'**
  String get careContextAwayDatesStepTitle;

  /// No description provided for @careContextAwayDatesStepBody.
  ///
  /// In en, this message translates to:
  /// **'Select the first and last day of your absence.'**
  String get careContextAwayDatesStepBody;

  /// No description provided for @careContextAwayDatesRangeLabel.
  ///
  /// In en, this message translates to:
  /// **'Absence dates'**
  String get careContextAwayDatesRangeLabel;

  /// No description provided for @careContextAwayStartsOnLabel.
  ///
  /// In en, this message translates to:
  /// **'First day'**
  String get careContextAwayStartsOnLabel;

  /// No description provided for @careContextAwayEndsOnLabel.
  ///
  /// In en, this message translates to:
  /// **'Last day'**
  String get careContextAwayEndsOnLabel;

  /// No description provided for @careContextAwayDatesRequired.
  ///
  /// In en, this message translates to:
  /// **'Select your absence dates.'**
  String get careContextAwayDatesRequired;

  /// No description provided for @careContextAwayDatesInvalid.
  ///
  /// In en, this message translates to:
  /// **'Last day must be on or after the first day.'**
  String get careContextAwayDatesInvalid;

  /// No description provided for @careContextAwayDatesHorizon.
  ///
  /// In en, this message translates to:
  /// **'Dates must be within the next 12 months.'**
  String get careContextAwayDatesHorizon;

  /// No description provided for @careContextAwayPetsStepTitle.
  ///
  /// In en, this message translates to:
  /// **'Which pets?'**
  String get careContextAwayPetsStepTitle;

  /// No description provided for @careContextAwayPetsStepBody.
  ///
  /// In en, this message translates to:
  /// **'Select the pets this absence applies to.'**
  String get careContextAwayPetsStepBody;

  /// No description provided for @careContextAwayPetsRequired.
  ///
  /// In en, this message translates to:
  /// **'Select at least one pet.'**
  String get careContextAwayPetsRequired;

  /// No description provided for @careContextAwayPreviewStepTitle.
  ///
  /// In en, this message translates to:
  /// **'Care during your absence'**
  String get careContextAwayPreviewStepTitle;

  /// No description provided for @careContextAwayPreviewIntro.
  ///
  /// In en, this message translates to:
  /// **'Here\'s care for each pet during those dates.'**
  String get careContextAwayPreviewIntro;

  /// No description provided for @careContextAwayCreateReassuranceIntro.
  ///
  /// In en, this message translates to:
  /// **'After you save, you can review care that falls during these dates.'**
  String get careContextAwayCreateReassuranceIntro;

  /// No description provided for @careContextAwayReviewSectionTitle.
  ///
  /// In en, this message translates to:
  /// **'Care to review'**
  String get careContextAwayReviewSectionTitle;

  /// No description provided for @careContextAwayReviewImpactedDates.
  ///
  /// In en, this message translates to:
  /// **'{count, plural, =1{1 date during your absence} other{{count} dates during your absence}}'**
  String careContextAwayReviewImpactedDates(int count);

  /// No description provided for @careContextAwayReviewDatesAction.
  ///
  /// In en, this message translates to:
  /// **'Review dates'**
  String get careContextAwayReviewDatesAction;

  /// No description provided for @careContextAwayReviewBulkMode.
  ///
  /// In en, this message translates to:
  /// **'Select'**
  String get careContextAwayReviewBulkMode;

  /// No description provided for @careContextAwayReviewBulkKeepCarer.
  ///
  /// In en, this message translates to:
  /// **'Keep with carer'**
  String get careContextAwayReviewBulkKeepCarer;

  /// No description provided for @careContextAwayReviewBulkSelectAll.
  ///
  /// In en, this message translates to:
  /// **'Select all'**
  String get careContextAwayReviewBulkSelectAll;

  /// No description provided for @careContextAwayReviewBulkClear.
  ///
  /// In en, this message translates to:
  /// **'Clear selection'**
  String get careContextAwayReviewBulkClear;

  /// No description provided for @careContextAwayReviewBulkKeepCarerDisabled.
  ///
  /// In en, this message translates to:
  /// **'Assign a carer or change your selection to use this action.'**
  String get careContextAwayReviewBulkKeepCarerDisabled;

  /// No description provided for @careContextAwayPlannedCareExpand.
  ///
  /// In en, this message translates to:
  /// **'All planned care'**
  String get careContextAwayPlannedCareExpand;

  /// No description provided for @careContextCoverageHasCareItemsToReview.
  ///
  /// In en, this message translates to:
  /// **'{count, plural, =1{1 care item to review} other{{count} care items to review}}'**
  String careContextCoverageHasCareItemsToReview(int count);

  /// No description provided for @careContextAwayPreviewDateRange.
  ///
  /// In en, this message translates to:
  /// **'{startDate} to {endDate}'**
  String careContextAwayPreviewDateRange(String startDate, String endDate);

  /// No description provided for @careContextAwayPreviewLoading.
  ///
  /// In en, this message translates to:
  /// **'Loading care preview…'**
  String get careContextAwayPreviewLoading;

  /// No description provided for @careContextAwayPreviewError.
  ///
  /// In en, this message translates to:
  /// **'Could not load care preview. Try again.'**
  String get careContextAwayPreviewError;

  /// No description provided for @careContextAwaySaveAction.
  ///
  /// In en, this message translates to:
  /// **'Save absence'**
  String get careContextAwaySaveAction;

  /// No description provided for @careContextAwaySaveSuccess.
  ///
  /// In en, this message translates to:
  /// **'Absence saved.'**
  String get careContextAwaySaveSuccess;

  /// No description provided for @careContextAwaySaveFailed.
  ///
  /// In en, this message translates to:
  /// **'Could not save absence. Try again.'**
  String get careContextAwaySaveFailed;

  /// No description provided for @careContextAwaySkipSave.
  ///
  /// In en, this message translates to:
  /// **'Done without saving'**
  String get careContextAwaySkipSave;

  /// No description provided for @careContextAwayOverlapWarning.
  ///
  /// In en, this message translates to:
  /// **'{petName} already has an absence from {startDate} to {endDate}.'**
  String careContextAwayOverlapWarning(
    String petName,
    String startDate,
    String endDate,
  );

  /// No description provided for @careContextCoverageNothingScheduled.
  ///
  /// In en, this message translates to:
  /// **'Nothing scheduled in this period.'**
  String get careContextCoverageNothingScheduled;

  /// No description provided for @careContextCoverageAllCompleted.
  ///
  /// In en, this message translates to:
  /// **'Scheduled care in this period is already completed.'**
  String get careContextCoverageAllCompleted;

  /// No description provided for @careContextCoverageNoUnresolved.
  ///
  /// In en, this message translates to:
  /// **'Nothing left to review in this period.'**
  String get careContextCoverageNoUnresolved;

  /// No description provided for @careContextCoverageHasItemsToReview.
  ///
  /// In en, this message translates to:
  /// **'{count, plural, =1{1 item to review} other{{count} items to review}}'**
  String careContextCoverageHasItemsToReview(int count);

  /// No description provided for @careContextCoverageIndeterminate.
  ///
  /// In en, this message translates to:
  /// **'Some dates in this period are not yet known.'**
  String get careContextCoverageIndeterminate;

  /// No description provided for @careContextCoverageIndeterminateQualifier.
  ///
  /// In en, this message translates to:
  /// **'Shown items are confirmed; later dates may still change.'**
  String get careContextCoverageIndeterminateQualifier;

  /// No description provided for @careContextPreviewItemPending.
  ///
  /// In en, this message translates to:
  /// **'Due {date}'**
  String careContextPreviewItemPending(String date);

  /// No description provided for @careContextPreviewItemCompleted.
  ///
  /// In en, this message translates to:
  /// **'Completed {date}'**
  String careContextPreviewItemCompleted(String date);

  /// No description provided for @careContextPreviewItemSkipped.
  ///
  /// In en, this message translates to:
  /// **'Skipped {date}'**
  String careContextPreviewItemSkipped(String date);

  /// No description provided for @careContextAwayContinue.
  ///
  /// In en, this message translates to:
  /// **'Continue'**
  String get careContextAwayContinue;

  /// No description provided for @careContextAwayBack.
  ///
  /// In en, this message translates to:
  /// **'Back'**
  String get careContextAwayBack;

  /// No description provided for @careContextAbsenceDefaultTitle.
  ///
  /// In en, this message translates to:
  /// **'Absence'**
  String get careContextAbsenceDefaultTitle;

  /// Hub traveller line for a shared trip whose declarer has no display name.
  ///
  /// In en, this message translates to:
  /// **'Another pet parent is away'**
  String get careContextTravellerOtherAway;

  /// No description provided for @careContextTravellerYouAway.
  ///
  /// In en, this message translates to:
  /// **'You\'re away'**
  String get careContextTravellerYouAway;

  /// No description provided for @careContextTravellerNameAway.
  ///
  /// In en, this message translates to:
  /// **'{name} is away'**
  String careContextTravellerNameAway(String name);

  /// No description provided for @careContextHubYourAbsences.
  ///
  /// In en, this message translates to:
  /// **'Your absences'**
  String get careContextHubYourAbsences;

  /// No description provided for @careContextHubOtherPeoplesAbsences.
  ///
  /// In en, this message translates to:
  /// **'Other people\'s absences'**
  String get careContextHubOtherPeoplesAbsences;

  /// No description provided for @careContextHubActiveNow.
  ///
  /// In en, this message translates to:
  /// **'Active now'**
  String get careContextHubActiveNow;

  /// No description provided for @careContextHubUpcoming.
  ///
  /// In en, this message translates to:
  /// **'Upcoming'**
  String get careContextHubUpcoming;

  /// No description provided for @careContextHubPast.
  ///
  /// In en, this message translates to:
  /// **'Past'**
  String get careContextHubPast;

  /// No description provided for @careContextPlanAnAbsence.
  ///
  /// In en, this message translates to:
  /// **'Plan an absence'**
  String get careContextPlanAnAbsence;

  /// No description provided for @careContextAddPetToAbsence.
  ///
  /// In en, this message translates to:
  /// **'Add a pet'**
  String get careContextAddPetToAbsence;

  /// No description provided for @careContextAddPetToAbsenceTitle.
  ///
  /// In en, this message translates to:
  /// **'Add a pet to this absence'**
  String get careContextAddPetToAbsenceTitle;

  /// No description provided for @careContextAddPetNoneAvailable.
  ///
  /// In en, this message translates to:
  /// **'No other pets are available to add.'**
  String get careContextAddPetNoneAvailable;

  /// No description provided for @careContextAddPetSuccess.
  ///
  /// In en, this message translates to:
  /// **'Pet added to this absence.'**
  String get careContextAddPetSuccess;

  /// No description provided for @careContextAddPetFailed.
  ///
  /// In en, this message translates to:
  /// **'Could not add pet. Try again.'**
  String get careContextAddPetFailed;

  /// No description provided for @careContextRemovePetFromAbsence.
  ///
  /// In en, this message translates to:
  /// **'Remove {pet} from this absence'**
  String careContextRemovePetFromAbsence(String pet);

  /// No description provided for @careContextRemovePetConfirmTitle.
  ///
  /// In en, this message translates to:
  /// **'Remove {pet} from this absence?'**
  String careContextRemovePetConfirmTitle(String pet);

  /// No description provided for @careContextRemovePetConfirmBody.
  ///
  /// In en, this message translates to:
  /// **'This removes this pet\'s carer assignment, notes for this pet, and care decisions made for this trip. Care items and their dates won\'t change.'**
  String get careContextRemovePetConfirmBody;

  /// No description provided for @careContextRemovePetLastConfirmBody.
  ///
  /// In en, this message translates to:
  /// **'{pet} is the only pet on this absence. Removing it deletes the absence.'**
  String careContextRemovePetLastConfirmBody(String pet);

  /// No description provided for @careContextRemovePetConfirmAction.
  ///
  /// In en, this message translates to:
  /// **'Remove pet'**
  String get careContextRemovePetConfirmAction;

  /// No description provided for @careContextRemovePetSuccess.
  ///
  /// In en, this message translates to:
  /// **'{pet} was removed from this absence.'**
  String careContextRemovePetSuccess(String pet);

  /// No description provided for @careContextRemovePetAbsenceDeleted.
  ///
  /// In en, this message translates to:
  /// **'This absence was deleted.'**
  String get careContextRemovePetAbsenceDeleted;

  /// No description provided for @careContextRemovePetFailed.
  ///
  /// In en, this message translates to:
  /// **'Could not remove pet. Try again.'**
  String get careContextRemovePetFailed;

  /// No description provided for @careContextPetPageAwaySectionTitle.
  ///
  /// In en, this message translates to:
  /// **'Away plans'**
  String get careContextPetPageAwaySectionTitle;

  /// No description provided for @careContextPetPageAllAbsences.
  ///
  /// In en, this message translates to:
  /// **'All absences'**
  String get careContextPetPageAllAbsences;

  /// No description provided for @careContextAbsencePetsSectionTitle.
  ///
  /// In en, this message translates to:
  /// **'Pets on this absence'**
  String get careContextAbsencePetsSectionTitle;

  /// No description provided for @careContextSeePetAwayPlan.
  ///
  /// In en, this message translates to:
  /// **'See {pet}\'s away plan'**
  String careContextSeePetAwayPlan(String pet);

  /// No description provided for @careContextPetAwayPlanTitle.
  ///
  /// In en, this message translates to:
  /// **'{pet}\'s away plan'**
  String careContextPetAwayPlanTitle(String pet);

  /// No description provided for @careContextSeeAbsence.
  ///
  /// In en, this message translates to:
  /// **'See absence'**
  String get careContextSeeAbsence;

  /// No description provided for @careContextTripNotesForWholeTrip.
  ///
  /// In en, this message translates to:
  /// **'Trip notes (whole trip)'**
  String get careContextTripNotesForWholeTrip;

  /// No description provided for @careContextPetNotesSectionTitle.
  ///
  /// In en, this message translates to:
  /// **'Notes for {pet}'**
  String careContextPetNotesSectionTitle(String pet);

  /// No description provided for @careContextPetNotesSaveFailed.
  ///
  /// In en, this message translates to:
  /// **'Could not save notes. Try again.'**
  String get careContextPetNotesSaveFailed;

  /// No description provided for @careContextCareItemOpenAwayPlan.
  ///
  /// In en, this message translates to:
  /// **'Open away plan'**
  String get careContextCareItemOpenAwayPlan;

  /// No description provided for @awayPlanningPetStatusNoCarer.
  ///
  /// In en, this message translates to:
  /// **'No carer yet'**
  String get awayPlanningPetStatusNoCarer;

  /// No description provided for @awayPlanningPetStatusCarerUnavailable.
  ///
  /// In en, this message translates to:
  /// **'Carer no longer available'**
  String get awayPlanningPetStatusCarerUnavailable;

  /// No description provided for @awayPlanningPetStatusReviewCount.
  ///
  /// In en, this message translates to:
  /// **'{count, plural, =1{1 to review} other{{count} to review}}'**
  String awayPlanningPetStatusReviewCount(int count);

  /// No description provided for @careContextAwayPlanTitle.
  ///
  /// In en, this message translates to:
  /// **'Away plan'**
  String get careContextAwayPlanTitle;

  /// No description provided for @careContextAwayPlanLoadError.
  ///
  /// In en, this message translates to:
  /// **'Could not load this away plan. Try again.'**
  String get careContextAwayPlanLoadError;

  /// Accessible label while the away plans hub list loads (LabelledProgress).
  ///
  /// In en, this message translates to:
  /// **'Loading away plans'**
  String get awayPlansLoading;

  /// Accessible label while an away plan detail screen loads prerequisites.
  ///
  /// In en, this message translates to:
  /// **'Loading away plan'**
  String get awayPlanLoading;

  /// Short caption on an active Away hub card when its readiness details fail to load.
  ///
  /// In en, this message translates to:
  /// **'Details unavailable'**
  String get awayHubDetailsUnavailable;

  /// Supplemental caption when pet names fail on a saved away plan card.
  ///
  /// In en, this message translates to:
  /// **'Pet names unavailable'**
  String get awayPetNamesUnavailable;

  /// Accessible label while pets load on the new away plan form.
  ///
  /// In en, this message translates to:
  /// **'Loading your pets'**
  String get awayPetsLoading;

  /// When the pet list loaded but none can be selected for a new away plan.
  ///
  /// In en, this message translates to:
  /// **'No pets are eligible for this absence. Passed-away pets are not included.'**
  String get awayNoEligiblePets;

  /// Primary error when pets fail to load on the away plan detail screen.
  ///
  /// In en, this message translates to:
  /// **'We couldn\'t load pets for this plan'**
  String get awayPlanPetsLoadError;

  /// No description provided for @careContextAwayPlanCareDuringTitle.
  ///
  /// In en, this message translates to:
  /// **'Care during your absence'**
  String get careContextAwayPlanCareDuringTitle;

  /// No description provided for @careContextAwayPlanWhoIsCaringTitle.
  ///
  /// In en, this message translates to:
  /// **'Who\'s caring'**
  String get careContextAwayPlanWhoIsCaringTitle;

  /// No description provided for @careContextAwayPlanDetailsTitle.
  ///
  /// In en, this message translates to:
  /// **'Plan details'**
  String get careContextAwayPlanDetailsTitle;

  /// No description provided for @careContextAwayPlanDatesLabel.
  ///
  /// In en, this message translates to:
  /// **'Dates'**
  String get careContextAwayPlanDatesLabel;

  /// No description provided for @careContextAwayPlanPetsLabel.
  ///
  /// In en, this message translates to:
  /// **'Pets'**
  String get careContextAwayPlanPetsLabel;

  /// No description provided for @careContextAwayPlanStatusLabel.
  ///
  /// In en, this message translates to:
  /// **'Status'**
  String get careContextAwayPlanStatusLabel;

  /// No description provided for @careContextAwayPlanStatusActive.
  ///
  /// In en, this message translates to:
  /// **'Active'**
  String get careContextAwayPlanStatusActive;

  /// No description provided for @careContextAwayPlanStatusCancelled.
  ///
  /// In en, this message translates to:
  /// **'Cancelled'**
  String get careContextAwayPlanStatusCancelled;

  /// No description provided for @careContextAwayPlanCarerCoverageTitle.
  ///
  /// In en, this message translates to:
  /// **'Carer coverage'**
  String get careContextAwayPlanCarerCoverageTitle;

  /// No description provided for @careContextAwayPlanCareCoverageTitle.
  ///
  /// In en, this message translates to:
  /// **'Care coverage'**
  String get careContextAwayPlanCareCoverageTitle;

  /// No description provided for @careContextAwayTitleLabel.
  ///
  /// In en, this message translates to:
  /// **'Title'**
  String get careContextAwayTitleLabel;

  /// No description provided for @careContextAwayTitleHint.
  ///
  /// In en, this message translates to:
  /// **'e.g. Ski week, Work trip'**
  String get careContextAwayTitleHint;

  /// No description provided for @careContextAwayTitleHelper.
  ///
  /// In en, this message translates to:
  /// **'Visible to your care team and handover PDF.'**
  String get careContextAwayTitleHelper;

  /// No description provided for @careContextAwayTripDetailsTitle.
  ///
  /// In en, this message translates to:
  /// **'Trip details'**
  String get careContextAwayTripDetailsTitle;

  /// No description provided for @careContextAwaySummaryEdit.
  ///
  /// In en, this message translates to:
  /// **'Edit'**
  String get careContextAwaySummaryEdit;

  /// No description provided for @careContextAwayDateChangeConfirmTitle.
  ///
  /// In en, this message translates to:
  /// **'Change absence dates?'**
  String get careContextAwayDateChangeConfirmTitle;

  /// No description provided for @careContextAwayDateChangeConfirmBody.
  ///
  /// In en, this message translates to:
  /// **'Changing dates can change when carers have app access, leave some care decisions outside the new range, and show new care to review. Check planned care after saving.'**
  String get careContextAwayDateChangeConfirmBody;

  /// No description provided for @careContextAwayGuestWidenConfirmTitle.
  ///
  /// In en, this message translates to:
  /// **'Extend carer access?'**
  String get careContextAwayGuestWidenConfirmTitle;

  /// No description provided for @careContextAwayGuestWidenConfirmBody.
  ///
  /// In en, this message translates to:
  /// **'Extending these dates widens app access for carers invited to this absence. Continue?'**
  String get careContextAwayGuestWidenConfirmBody;

  /// No description provided for @careContextAwayEditTooltip.
  ///
  /// In en, this message translates to:
  /// **'Edit trip details'**
  String get careContextAwayEditTooltip;

  /// No description provided for @careContextAwayEditTitle.
  ///
  /// In en, this message translates to:
  /// **'Trip details'**
  String get careContextAwayEditTitle;

  /// No description provided for @careContextAwayEditDeleteTitle.
  ///
  /// In en, this message translates to:
  /// **'Delete this away plan?'**
  String get careContextAwayEditDeleteTitle;

  /// No description provided for @careContextAwayEditDeleteBody.
  ///
  /// In en, this message translates to:
  /// **'This cancels the whole absence plan for every pet, not just one pet or carer. This can\'t be undone from the app.'**
  String get careContextAwayEditDeleteBody;

  /// No description provided for @careContextAwayEditDeleteAction.
  ///
  /// In en, this message translates to:
  /// **'Delete plan'**
  String get careContextAwayEditDeleteAction;

  /// No description provided for @careContextAwayEditDeleteFailed.
  ///
  /// In en, this message translates to:
  /// **'Could not delete this away plan. Try again.'**
  String get careContextAwayEditDeleteFailed;

  /// No description provided for @awayPlanningCarerCoverageAllHaveCarers.
  ///
  /// In en, this message translates to:
  /// **'Every pet has a carer assigned.'**
  String get awayPlanningCarerCoverageAllHaveCarers;

  /// No description provided for @awayPlanningCarerCoverageSomeHaveCarers.
  ///
  /// In en, this message translates to:
  /// **'{assigned} of {total} pets have a carer assigned.'**
  String awayPlanningCarerCoverageSomeHaveCarers(int assigned, int total);

  /// No description provided for @awayPlanningCarerCoverageNoneHaveCarers.
  ///
  /// In en, this message translates to:
  /// **'No pets have a carer assigned yet.'**
  String get awayPlanningCarerCoverageNoneHaveCarers;

  /// No description provided for @awayPlanningCarerRemoved.
  ///
  /// In en, this message translates to:
  /// **'Carer removed'**
  String get awayPlanningCarerRemoved;

  /// No description provided for @awayPlanningCarerUnset.
  ///
  /// In en, this message translates to:
  /// **'No carer assigned'**
  String get awayPlanningCarerUnset;

  /// No description provided for @awayPlanningCarerSharedAccess.
  ///
  /// In en, this message translates to:
  /// **'{name} · Shared access'**
  String awayPlanningCarerSharedAccess(String name);

  /// No description provided for @awayPlanningCarerNoteOnly.
  ///
  /// In en, this message translates to:
  /// **'{name} · No AgathaTrack access'**
  String awayPlanningCarerNoteOnly(String name);

  /// No description provided for @awayPlanningCarerNoteOnlyWithNote.
  ///
  /// In en, this message translates to:
  /// **'{name} · {note} · No AgathaTrack access'**
  String awayPlanningCarerNoteOnlyWithNote(String name, String note);

  /// No description provided for @awayPlanningCarerSharedUserFallback.
  ///
  /// In en, this message translates to:
  /// **'Shared user'**
  String get awayPlanningCarerSharedUserFallback;

  /// No description provided for @awayPlanningCarerEditTitle.
  ///
  /// In en, this message translates to:
  /// **'Who\'s caring for {petName}'**
  String awayPlanningCarerEditTitle(String petName);

  /// No description provided for @awayPlanningCarerEditButtonLabel.
  ///
  /// In en, this message translates to:
  /// **'Edit carer for {petName}'**
  String awayPlanningCarerEditButtonLabel(String petName);

  /// No description provided for @awayPlanningCarerEditSharedUser.
  ///
  /// In en, this message translates to:
  /// **'Choose from people with shared access'**
  String get awayPlanningCarerEditSharedUser;

  /// No description provided for @awayPlanningCarerEditNoteOnly.
  ///
  /// In en, this message translates to:
  /// **'Add someone without shared access'**
  String get awayPlanningCarerEditNoteOnly;

  /// No description provided for @awayPlanningCarerEditClear.
  ///
  /// In en, this message translates to:
  /// **'Clear carer'**
  String get awayPlanningCarerEditClear;

  /// No description provided for @awayPlanningCarerEditCandidatesEmpty.
  ///
  /// In en, this message translates to:
  /// **'No one else has shared access to this pet yet.'**
  String get awayPlanningCarerEditCandidatesEmpty;

  /// No description provided for @awayPlanningCarerEditContactsEmpty.
  ///
  /// In en, this message translates to:
  /// **'Add someone in People before assigning a carer.'**
  String get awayPlanningCarerEditContactsEmpty;

  /// No description provided for @awayPlanningHandoverContactsTitle.
  ///
  /// In en, this message translates to:
  /// **'Emergency and veterinary contacts'**
  String get awayPlanningHandoverContactsTitle;

  /// No description provided for @awayPlanningHandoverContactLine.
  ///
  /// In en, this message translates to:
  /// **'{role}: {name}'**
  String awayPlanningHandoverContactLine(String role, String name);

  /// No description provided for @awayPlanningHandoverPrimaryVet.
  ///
  /// In en, this message translates to:
  /// **'Primary vet'**
  String get awayPlanningHandoverPrimaryVet;

  /// No description provided for @awayPlanningHandoverOutOfHoursVet.
  ///
  /// In en, this message translates to:
  /// **'Out-of-hours vet'**
  String get awayPlanningHandoverOutOfHoursVet;

  /// No description provided for @awayPlanningHandoverEmergencyContact.
  ///
  /// In en, this message translates to:
  /// **'Emergency contact'**
  String get awayPlanningHandoverEmergencyContact;

  /// No description provided for @awayPlanningCarerEditNameLabel.
  ///
  /// In en, this message translates to:
  /// **'Name'**
  String get awayPlanningCarerEditNameLabel;

  /// No description provided for @awayPlanningCarerEditNoteLabel.
  ///
  /// In en, this message translates to:
  /// **'Note (optional)'**
  String get awayPlanningCarerEditNoteLabel;

  /// No description provided for @awayPlanningCarerEditCandidatesLoading.
  ///
  /// In en, this message translates to:
  /// **'Loading people with shared access…'**
  String get awayPlanningCarerEditCandidatesLoading;

  /// No description provided for @awayPlanningCarerEditCandidatesFailed.
  ///
  /// In en, this message translates to:
  /// **'Could not load people with shared access.'**
  String get awayPlanningCarerEditCandidatesFailed;

  /// No description provided for @awayPlanningCarerEditSaveAction.
  ///
  /// In en, this message translates to:
  /// **'Save carer'**
  String get awayPlanningCarerEditSaveAction;

  /// No description provided for @awayPlanningCarerEditSaveFailedForbidden.
  ///
  /// In en, this message translates to:
  /// **'That person no longer has shared access. Pick another or add a name.'**
  String get awayPlanningCarerEditSaveFailedForbidden;

  /// No description provided for @awayPlanningCarerEditSaveFailed.
  ///
  /// In en, this message translates to:
  /// **'Could not save the carer. Try again.'**
  String get awayPlanningCarerEditSaveFailed;

  /// No description provided for @awayPlanningCarerInviteOfferTitle.
  ///
  /// In en, this message translates to:
  /// **'Invite this carer for other pets too?'**
  String get awayPlanningCarerInviteOfferTitle;

  /// No description provided for @awayPlanningCarerInviteOfferBody.
  ///
  /// In en, this message translates to:
  /// **'This carer is also assigned to these pets on this absence. Choose which ones to include in the app invite.'**
  String get awayPlanningCarerInviteOfferBody;

  /// No description provided for @awayPlanningCarerInviteOnlyThisPet.
  ///
  /// In en, this message translates to:
  /// **'Only this pet'**
  String get awayPlanningCarerInviteOnlyThisPet;

  /// No description provided for @awayPlanningCarerInviteIncludeSelected.
  ///
  /// In en, this message translates to:
  /// **'Include selected pets'**
  String get awayPlanningCarerInviteIncludeSelected;

  /// No description provided for @awayPlanningCarerInviteSendAction.
  ///
  /// In en, this message translates to:
  /// **'Send app invite'**
  String get awayPlanningCarerInviteSendAction;

  /// No description provided for @awayPlanningCarerInviteSent.
  ///
  /// In en, this message translates to:
  /// **'App invite sent.'**
  String get awayPlanningCarerInviteSent;

  /// No description provided for @awayPlanningCarerInviteFailed.
  ///
  /// In en, this message translates to:
  /// **'Could not send the app invite. Try again.'**
  String get awayPlanningCarerInviteFailed;

  /// No description provided for @awayPlanningCarerEditPetNoteLabel.
  ///
  /// In en, this message translates to:
  /// **'Notes for {petName}'**
  String awayPlanningCarerEditPetNoteLabel(String petName);

  /// No description provided for @awayPlanningPetCarerCoverageAssigned.
  ///
  /// In en, this message translates to:
  /// **'{petName} has a carer assigned.'**
  String awayPlanningPetCarerCoverageAssigned(String petName);

  /// No description provided for @awayPlanningPetCarerCoverageUnassigned.
  ///
  /// In en, this message translates to:
  /// **'No carer assigned for {petName}.'**
  String awayPlanningPetCarerCoverageUnassigned(String petName);

  /// No description provided for @awayPlanningPetCarerCoverageRemoved.
  ///
  /// In en, this message translates to:
  /// **'Carer removed for {petName}.'**
  String awayPlanningPetCarerCoverageRemoved(String petName);

  /// No description provided for @awayPlanningHandoverTripNotesTitle.
  ///
  /// In en, this message translates to:
  /// **'Trip notes'**
  String get awayPlanningHandoverTripNotesTitle;

  /// No description provided for @awayPlanningDownloadPetPlan.
  ///
  /// In en, this message translates to:
  /// **'Download plan for {petName}'**
  String awayPlanningDownloadPetPlan(String petName);

  /// No description provided for @awayPlanningRoutineAllDay.
  ///
  /// In en, this message translates to:
  /// **'All day'**
  String get awayPlanningRoutineAllDay;

  /// No description provided for @awayPlanningRoutineRowSubtitle.
  ///
  /// In en, this message translates to:
  /// **'{time} · {count, plural, =1{1 occurrence} other{{count} occurrences}} · {dateRange}'**
  String awayPlanningRoutineRowSubtitle(
    String time,
    int count,
    String dateRange,
  );

  /// No description provided for @awayPlanningScheduleRoutineTitle.
  ///
  /// In en, this message translates to:
  /// **'Routine care'**
  String get awayPlanningScheduleRoutineTitle;

  /// No description provided for @awayPlanningScheduleDatedTitle.
  ///
  /// In en, this message translates to:
  /// **'Planned care'**
  String get awayPlanningScheduleDatedTitle;

  /// No description provided for @awayPlanningDuringAbsenceSubtitle.
  ///
  /// In en, this message translates to:
  /// **'Care during this absence'**
  String get awayPlanningDuringAbsenceSubtitle;

  /// No description provided for @awayPlanningPreAbsenceOverdueAction.
  ///
  /// In en, this message translates to:
  /// **'Review overdue care before you go'**
  String get awayPlanningPreAbsenceOverdueAction;

  /// No description provided for @awayPlanningSeeOptions.
  ///
  /// In en, this message translates to:
  /// **'See options'**
  String get awayPlanningSeeOptions;

  /// No description provided for @awayPlanningScheduleIndeterminateTitle.
  ///
  /// In en, this message translates to:
  /// **'Indeterminate care'**
  String get awayPlanningScheduleIndeterminateTitle;

  /// No description provided for @awayPlanningEventRepeatsFromUntil.
  ///
  /// In en, this message translates to:
  /// **'Repeats every {interval} {period} from {start} until {end}'**
  String awayPlanningEventRepeatsFromUntil(
    int interval,
    String period,
    String start,
    String end,
  );

  /// No description provided for @awayPlanningEventRepeatsFromCompletion.
  ///
  /// In en, this message translates to:
  /// **'Repeats every {interval} {period}, from completion'**
  String awayPlanningEventRepeatsFromCompletion(int interval, String period);

  /// No description provided for @awayPlanningEventSingleCareOn.
  ///
  /// In en, this message translates to:
  /// **'Single care on {date}'**
  String awayPlanningEventSingleCareOn(String date);

  /// No description provided for @awayPlanningEventNextDueDate.
  ///
  /// In en, this message translates to:
  /// **'Next due date: {date}'**
  String awayPlanningEventNextDueDate(String date);

  /// No description provided for @awayPlanningEventTimeOfDay.
  ///
  /// In en, this message translates to:
  /// **'Time of day: {time}'**
  String awayPlanningEventTimeOfDay(String time);

  /// No description provided for @awayPlanningChainAnchorExplainer.
  ///
  /// In en, this message translates to:
  /// **'Dates for some care events depend on when the previous one is completed, and may shift.'**
  String get awayPlanningChainAnchorExplainer;

  /// No description provided for @awayPlanningIndeterminatePending.
  ///
  /// In en, this message translates to:
  /// **'Waiting on an earlier date'**
  String get awayPlanningIndeterminatePending;

  /// No description provided for @awayPlanningIndeterminateChain.
  ///
  /// In en, this message translates to:
  /// **'Depends on earlier care in the chain'**
  String get awayPlanningIndeterminateChain;

  /// No description provided for @awayPlanningIndeterminateGeneric.
  ///
  /// In en, this message translates to:
  /// **'Timing not yet known'**
  String get awayPlanningIndeterminateGeneric;

  /// No description provided for @awayPlanningOpenDueBeforeLeave.
  ///
  /// In en, this message translates to:
  /// **'{date} · Due before you leave'**
  String awayPlanningOpenDueBeforeLeave(String date);

  /// No description provided for @awayPlanningPlannedOn.
  ///
  /// In en, this message translates to:
  /// **'Planned: {date}'**
  String awayPlanningPlannedOn(String date);

  /// No description provided for @awayPlanningEstimatedOn.
  ///
  /// In en, this message translates to:
  /// **'Estimated: {date}'**
  String awayPlanningEstimatedOn(String date);

  /// No description provided for @awayPlanningInWindowRange.
  ///
  /// In en, this message translates to:
  /// **'{count} times, {first} – {last}'**
  String awayPlanningInWindowRange(int count, String first, String last);

  /// No description provided for @awayPlanningEstimateFootnote.
  ///
  /// In en, this message translates to:
  /// **'Estimated dates assume you complete overdue care today, then keep to the usual interval.'**
  String get awayPlanningEstimateFootnote;

  /// No description provided for @awayPlanningPaused.
  ///
  /// In en, this message translates to:
  /// **'Paused'**
  String get awayPlanningPaused;

  /// No description provided for @rescheduleActionLabel.
  ///
  /// In en, this message translates to:
  /// **'Change date'**
  String get rescheduleActionLabel;

  /// No description provided for @rescheduleGapWarning.
  ///
  /// In en, this message translates to:
  /// **'This will be {x} days after the last one instead of {y}.'**
  String rescheduleGapWarning(int x, int y);

  /// No description provided for @rescheduleUsualGap.
  ///
  /// In en, this message translates to:
  /// **'Usual interval: {y} days.'**
  String rescheduleUsualGap(int y);

  /// No description provided for @reschedulePreviewCalendar.
  ///
  /// In en, this message translates to:
  /// **'Next ones: {dates}'**
  String reschedulePreviewCalendar(String dates);

  /// No description provided for @reschedulePreviewCompletion.
  ///
  /// In en, this message translates to:
  /// **'Next one estimated around {date} if done on {newDate}.'**
  String reschedulePreviewCompletion(String date, String newDate);

  /// No description provided for @rescheduleVetScheduleCaution.
  ///
  /// In en, this message translates to:
  /// **'This care usually follows a vet\'s schedule. Check with your vet before changing it.'**
  String get rescheduleVetScheduleCaution;

  /// No description provided for @rescheduleEarlierOnlyLaterCaution.
  ///
  /// In en, this message translates to:
  /// **'This care is usually done earlier than scheduled, not later.'**
  String get rescheduleEarlierOnlyLaterCaution;

  /// No description provided for @rescheduleFlexibilityCaution.
  ///
  /// In en, this message translates to:
  /// **'This move is farther than the usual flexibility for this care item.'**
  String get rescheduleFlexibilityCaution;

  /// No description provided for @awayPlanningPlanThis.
  ///
  /// In en, this message translates to:
  /// **'Plan this'**
  String get awayPlanningPlanThis;

  /// No description provided for @plannerMoveLine.
  ///
  /// In en, this message translates to:
  /// **'Move from {from} to {to}'**
  String plannerMoveLine(String from, String to);

  /// No description provided for @plannerReasonBeforeDeparture.
  ///
  /// In en, this message translates to:
  /// **'Done before you leave, so your carer doesn\'t need to.'**
  String get plannerReasonBeforeDeparture;

  /// No description provided for @plannerReasonAfterReturn.
  ///
  /// In en, this message translates to:
  /// **'Done after you\'re back, so your carer doesn\'t need to.'**
  String get plannerReasonAfterReturn;

  /// No description provided for @plannerCarerTasks.
  ///
  /// In en, this message translates to:
  /// **'{count, plural, one{1 care task} other{{count} care tasks}} for your carer during this absence.'**
  String plannerCarerTasks(int count);

  /// No description provided for @plannerAccept.
  ///
  /// In en, this message translates to:
  /// **'Accept'**
  String get plannerAccept;

  /// No description provided for @plannerNotNow.
  ///
  /// In en, this message translates to:
  /// **'Not now'**
  String get plannerNotNow;

  /// No description provided for @plannerDisclaimer.
  ///
  /// In en, this message translates to:
  /// **'Suggested dates are planning helpers, not medical advice.'**
  String get plannerDisclaimer;

  /// No description provided for @occurrenceRescheduled.
  ///
  /// In en, this message translates to:
  /// **'Date changed'**
  String get occurrenceRescheduled;

  /// No description provided for @snackbarUndo.
  ///
  /// In en, this message translates to:
  /// **'Undo'**
  String get snackbarUndo;

  /// No description provided for @petTagsTitle.
  ///
  /// In en, this message translates to:
  /// **'Pet tags'**
  String get petTagsTitle;

  /// No description provided for @petTagsSubtitle.
  ///
  /// In en, this message translates to:
  /// **'Private labels to organize your pet list. Only you can see them.'**
  String get petTagsSubtitle;

  /// No description provided for @petTagsManage.
  ///
  /// In en, this message translates to:
  /// **'Manage tags'**
  String get petTagsManage;

  /// No description provided for @petTagsAdd.
  ///
  /// In en, this message translates to:
  /// **'Add tag'**
  String get petTagsAdd;

  /// No description provided for @petTagsRename.
  ///
  /// In en, this message translates to:
  /// **'Rename'**
  String get petTagsRename;

  /// No description provided for @petTagsDelete.
  ///
  /// In en, this message translates to:
  /// **'Delete tag'**
  String get petTagsDelete;

  /// No description provided for @petTagsDeleteConfirm.
  ///
  /// In en, this message translates to:
  /// **'Remove \"{name}\" from all pets?'**
  String petTagsDeleteConfirm(String name);

  /// No description provided for @petTagsEmpty.
  ///
  /// In en, this message translates to:
  /// **'No tags yet. Create one to group pets on your All Pets screen.'**
  String get petTagsEmpty;

  /// No description provided for @petTagsLoadError.
  ///
  /// In en, this message translates to:
  /// **'We couldn\'t load your tags'**
  String get petTagsLoadError;

  /// No description provided for @petTagDeleteFailed.
  ///
  /// In en, this message translates to:
  /// **'Couldn\'t delete that tag. Try again.'**
  String get petTagDeleteFailed;

  /// No description provided for @petTagsNameHint.
  ///
  /// In en, this message translates to:
  /// **'Tag name'**
  String get petTagsNameHint;

  /// No description provided for @petTagNameRequired.
  ///
  /// In en, this message translates to:
  /// **'Enter a tag name'**
  String get petTagNameRequired;

  /// No description provided for @petTagUsageCount.
  ///
  /// In en, this message translates to:
  /// **'{count, plural, =1{Used by 1 pet} other{Used by {count} pets}}'**
  String petTagUsageCount(int count);

  /// No description provided for @petTagsMyTags.
  ///
  /// In en, this message translates to:
  /// **'My tags'**
  String get petTagsMyTags;

  /// No description provided for @petTagsFilterDimension.
  ///
  /// In en, this message translates to:
  /// **'Tags'**
  String get petTagsFilterDimension;

  /// No description provided for @petTagsMatchAny.
  ///
  /// In en, this message translates to:
  /// **'Match any'**
  String get petTagsMatchAny;

  /// No description provided for @petTagsMatchAll.
  ///
  /// In en, this message translates to:
  /// **'Match all'**
  String get petTagsMatchAll;

  /// No description provided for @petTagsNoMatch.
  ///
  /// In en, this message translates to:
  /// **'No pets match these tags'**
  String get petTagsNoMatch;

  /// No description provided for @petTagsAssign.
  ///
  /// In en, this message translates to:
  /// **'Add tag'**
  String get petTagsAssign;

  /// No description provided for @petTagsCreateInSettings.
  ///
  /// In en, this message translates to:
  /// **'Create tags in Settings before assigning them here.'**
  String get petTagsCreateInSettings;

  /// No description provided for @peoplePageTitle.
  ///
  /// In en, this message translates to:
  /// **'Contacts'**
  String get peoplePageTitle;

  /// No description provided for @peopleTrustedCarersSection.
  ///
  /// In en, this message translates to:
  /// **'Trusted carers'**
  String get peopleTrustedCarersSection;

  /// No description provided for @peopleProfessionalsSection.
  ///
  /// In en, this message translates to:
  /// **'Pet professionals'**
  String get peopleProfessionalsSection;

  /// No description provided for @peopleEmptyCarers.
  ///
  /// In en, this message translates to:
  /// **'No trusted carers yet.'**
  String get peopleEmptyCarers;

  /// No description provided for @peopleEmptyProfessionals.
  ///
  /// In en, this message translates to:
  /// **'No pet professionals yet.'**
  String get peopleEmptyProfessionals;

  /// No description provided for @peopleAddPerson.
  ///
  /// In en, this message translates to:
  /// **'Add person'**
  String get peopleAddPerson;

  /// No description provided for @peopleDeskSeeAll.
  ///
  /// In en, this message translates to:
  /// **'See all'**
  String get peopleDeskSeeAll;

  /// No description provided for @peopleDeskEmptyBody.
  ///
  /// In en, this message translates to:
  /// **'Add carers and pet professionals so they appear on your dashboard and in away plans.'**
  String get peopleDeskEmptyBody;

  /// No description provided for @peopleDeskHouseholdRail.
  ///
  /// In en, this message translates to:
  /// **'Households'**
  String get peopleDeskHouseholdRail;

  /// No description provided for @peopleDeskLinkedPets.
  ///
  /// In en, this message translates to:
  /// **'{count, plural, =1{1 pet linked} other{{count} pets linked}}'**
  String peopleDeskLinkedPets(int count);

  /// No description provided for @peopleSearchHint.
  ///
  /// In en, this message translates to:
  /// **'Search contacts'**
  String get peopleSearchHint;

  /// No description provided for @peopleFilterAll.
  ///
  /// In en, this message translates to:
  /// **'All'**
  String get peopleFilterAll;

  /// No description provided for @peopleFilterHousehold.
  ///
  /// In en, this message translates to:
  /// **'Household'**
  String get peopleFilterHousehold;

  /// No description provided for @peopleFilterCarers.
  ///
  /// In en, this message translates to:
  /// **'Carers'**
  String get peopleFilterCarers;

  /// No description provided for @peopleFilterProfessionals.
  ///
  /// In en, this message translates to:
  /// **'Professionals'**
  String get peopleFilterProfessionals;

  /// No description provided for @peopleHouseholdDirectoryEmpty.
  ///
  /// In en, this message translates to:
  /// **'No contacts in this household directory yet.'**
  String get peopleHouseholdDirectoryEmpty;

  /// No description provided for @peopleKindLabel.
  ///
  /// In en, this message translates to:
  /// **'Kind'**
  String get peopleKindLabel;

  /// No description provided for @peopleKindPerson.
  ///
  /// In en, this message translates to:
  /// **'Person'**
  String get peopleKindPerson;

  /// No description provided for @peopleKindOrganisation.
  ///
  /// In en, this message translates to:
  /// **'Organisation'**
  String get peopleKindOrganisation;

  /// No description provided for @peopleRoleSitter.
  ///
  /// In en, this message translates to:
  /// **'Pet sitter'**
  String get peopleRoleSitter;

  /// No description provided for @peopleRoleWalker.
  ///
  /// In en, this message translates to:
  /// **'Dog walker'**
  String get peopleRoleWalker;

  /// No description provided for @peopleRoleVet.
  ///
  /// In en, this message translates to:
  /// **'Vet'**
  String get peopleRoleVet;

  /// No description provided for @peopleRoleVetNurse.
  ///
  /// In en, this message translates to:
  /// **'Vet nurse'**
  String get peopleRoleVetNurse;

  /// No description provided for @peopleRoleGroomer.
  ///
  /// In en, this message translates to:
  /// **'Groomer'**
  String get peopleRoleGroomer;

  /// No description provided for @peopleRoleTrainer.
  ///
  /// In en, this message translates to:
  /// **'Trainer'**
  String get peopleRoleTrainer;

  /// No description provided for @peopleRoleBehaviourist.
  ///
  /// In en, this message translates to:
  /// **'Behaviourist'**
  String get peopleRoleBehaviourist;

  /// No description provided for @peopleRoleBoarding.
  ///
  /// In en, this message translates to:
  /// **'Boarding / daycare'**
  String get peopleRoleBoarding;

  /// No description provided for @peopleRoleEmergencyContact.
  ///
  /// In en, this message translates to:
  /// **'Emergency contact'**
  String get peopleRoleEmergencyContact;

  /// No description provided for @peopleRoleOther.
  ///
  /// In en, this message translates to:
  /// **'Other'**
  String get peopleRoleOther;

  /// No description provided for @peopleNameLabel.
  ///
  /// In en, this message translates to:
  /// **'Name'**
  String get peopleNameLabel;

  /// No description provided for @peopleListLoadError.
  ///
  /// In en, this message translates to:
  /// **'Could not load contacts. Try again.'**
  String get peopleListLoadError;

  /// Exit when a person record is missing or a People sub-route fails.
  ///
  /// In en, this message translates to:
  /// **'Back to contacts'**
  String get peopleBackToContacts;

  /// Exit when a household record is missing or detail load fails.
  ///
  /// In en, this message translates to:
  /// **'Back to households'**
  String get peopleBackToHouseholds;

  /// Supplemental caption when personal pet list is loading or failed on household detail.
  ///
  /// In en, this message translates to:
  /// **'Your pets could not be loaded'**
  String get householdPetsUnavailable;

  /// No description provided for @accountPeopleRow.
  ///
  /// In en, this message translates to:
  /// **'Contacts'**
  String get accountPeopleRow;

  /// No description provided for @peopleDeskVetTeam.
  ///
  /// In en, this message translates to:
  /// **'Vet team'**
  String get peopleDeskVetTeam;

  /// No description provided for @peopleDetailNotFound.
  ///
  /// In en, this message translates to:
  /// **'This contact is no longer in your directory.'**
  String get peopleDetailNotFound;

  /// No description provided for @peopleEditPerson.
  ///
  /// In en, this message translates to:
  /// **'Edit details'**
  String get peopleEditPerson;

  /// No description provided for @peoplePrivateNoteLabel.
  ///
  /// In en, this message translates to:
  /// **'Private note'**
  String get peoplePrivateNoteLabel;

  /// No description provided for @peoplePrivateNoteHelper.
  ///
  /// In en, this message translates to:
  /// **'Only you can see this note.'**
  String get peoplePrivateNoteHelper;

  /// No description provided for @peoplePhoneLabel.
  ///
  /// In en, this message translates to:
  /// **'Phone'**
  String get peoplePhoneLabel;

  /// No description provided for @peopleEmailLabel.
  ///
  /// In en, this message translates to:
  /// **'Email'**
  String get peopleEmailLabel;

  /// No description provided for @peopleAddressLabel.
  ///
  /// In en, this message translates to:
  /// **'Address'**
  String get peopleAddressLabel;

  /// No description provided for @peopleWebsiteLabel.
  ///
  /// In en, this message translates to:
  /// **'Website'**
  String get peopleWebsiteLabel;

  /// No description provided for @peopleContactInformationTitle.
  ///
  /// In en, this message translates to:
  /// **'Contact information'**
  String get peopleContactInformationTitle;

  /// No description provided for @peopleContactInfoEmpty.
  ///
  /// In en, this message translates to:
  /// **'No phone, email or address yet. Add them in Edit details.'**
  String get peopleContactInfoEmpty;

  /// No description provided for @peopleOpenDirections.
  ///
  /// In en, this message translates to:
  /// **'Directions'**
  String get peopleOpenDirections;

  /// No description provided for @peopleOpenWebsite.
  ///
  /// In en, this message translates to:
  /// **'Open website'**
  String get peopleOpenWebsite;

  /// No description provided for @peopleCopiedToClipboard.
  ///
  /// In en, this message translates to:
  /// **'Copied to clipboard'**
  String get peopleCopiedToClipboard;

  /// No description provided for @peopleLinkedPetsTitle.
  ///
  /// In en, this message translates to:
  /// **'Related pets'**
  String get peopleLinkedPetsTitle;

  /// No description provided for @peopleNoLinkedPets.
  ///
  /// In en, this message translates to:
  /// **'No pets linked yet.'**
  String get peopleNoLinkedPets;

  /// No description provided for @peopleVetLinkedHelper.
  ///
  /// In en, this message translates to:
  /// **'Changes here also update this vet on your pets\' profiles.'**
  String get peopleVetLinkedHelper;

  /// No description provided for @peopleMarkInactive.
  ///
  /// In en, this message translates to:
  /// **'Mark inactive'**
  String get peopleMarkInactive;

  /// No description provided for @peopleMarkInactiveBody.
  ///
  /// In en, this message translates to:
  /// **'This contact stays visible where already linked, but won\'t appear in pickers.'**
  String get peopleMarkInactiveBody;

  /// No description provided for @peopleReactivate.
  ///
  /// In en, this message translates to:
  /// **'Reactivate'**
  String get peopleReactivate;

  /// No description provided for @peopleEditSectionIdentity.
  ///
  /// In en, this message translates to:
  /// **'Identity'**
  String get peopleEditSectionIdentity;

  /// No description provided for @peopleEditSectionContact.
  ///
  /// In en, this message translates to:
  /// **'Contact details'**
  String get peopleEditSectionContact;

  /// No description provided for @peopleEditSectionNotes.
  ///
  /// In en, this message translates to:
  /// **'Notes'**
  String get peopleEditSectionNotes;

  /// No description provided for @peopleEditLinkedReadOnlyHelper.
  ///
  /// In en, this message translates to:
  /// **'Name and email are managed by their linked account.'**
  String get peopleEditLinkedReadOnlyHelper;

  /// No description provided for @peopleEditLinkedReadOnlyError.
  ///
  /// In en, this message translates to:
  /// **'Name and email cannot be changed for a linked account.'**
  String get peopleEditLinkedReadOnlyError;

  /// No description provided for @peopleNameRequired.
  ///
  /// In en, this message translates to:
  /// **'Name is required'**
  String get peopleNameRequired;

  /// No description provided for @peopleEmailInvalid.
  ///
  /// In en, this message translates to:
  /// **'Enter a valid email address'**
  String get peopleEmailInvalid;

  /// No description provided for @peopleUsagesDialogTitle.
  ///
  /// In en, this message translates to:
  /// **'Contact still in use'**
  String get peopleUsagesDialogTitle;

  /// No description provided for @peopleUsagesDialogBody.
  ///
  /// In en, this message translates to:
  /// **'This contact is used in the places below. Replace them or mark inactive instead.'**
  String get peopleUsagesDialogBody;

  /// No description provided for @peopleUsagesReplace.
  ///
  /// In en, this message translates to:
  /// **'Replace…'**
  String get peopleUsagesReplace;

  /// No description provided for @peopleUsagesBlockedDelete.
  ///
  /// In en, this message translates to:
  /// **'Remove the usages below or mark inactive instead.'**
  String get peopleUsagesBlockedDelete;

  /// No description provided for @peopleReplaceSlotTitle.
  ///
  /// In en, this message translates to:
  /// **'Replace vet slot?'**
  String get peopleReplaceSlotTitle;

  /// No description provided for @peopleReplaceSlotBody.
  ///
  /// In en, this message translates to:
  /// **'Replace {name} as {petName}\'s vet?'**
  String peopleReplaceSlotBody(String name, String petName);

  /// No description provided for @peopleReplaceSlotConfirm.
  ///
  /// In en, this message translates to:
  /// **'Replace'**
  String get peopleReplaceSlotConfirm;

  /// No description provided for @peopleEditSetPrimaryVet.
  ///
  /// In en, this message translates to:
  /// **'Set as primary vet'**
  String get peopleEditSetPrimaryVet;

  /// No description provided for @peopleEditSetOutOfHoursVet.
  ///
  /// In en, this message translates to:
  /// **'Set as out-of-hours vet'**
  String get peopleEditSetOutOfHoursVet;

  /// No description provided for @peopleEditRemovePetLink.
  ///
  /// In en, this message translates to:
  /// **'Remove pet link'**
  String get peopleEditRemovePetLink;

  /// No description provided for @peopleEditEmergencyOrderTitle.
  ///
  /// In en, this message translates to:
  /// **'Emergency contact order'**
  String get peopleEditEmergencyOrderTitle;

  /// No description provided for @peopleMemberRemovalTitle.
  ///
  /// In en, this message translates to:
  /// **'Remove from household?'**
  String get peopleMemberRemovalTitle;

  /// No description provided for @peopleMemberRemovalBody.
  ///
  /// In en, this message translates to:
  /// **'They will lose household access. Other access may remain.'**
  String get peopleMemberRemovalBody;

  /// No description provided for @peopleMemberRemovalRemaining.
  ///
  /// In en, this message translates to:
  /// **'Access that remains:'**
  String get peopleMemberRemovalRemaining;

  /// No description provided for @peopleMemberRemovalHouseholdOnly.
  ///
  /// In en, this message translates to:
  /// **'Remove from household only'**
  String get peopleMemberRemovalHouseholdOnly;

  /// No description provided for @peopleMemberRemovalAllAccess.
  ///
  /// In en, this message translates to:
  /// **'Remove all access to my pets'**
  String get peopleMemberRemovalAllAccess;

  /// No description provided for @peopleMemberRemovalAction.
  ///
  /// In en, this message translates to:
  /// **'Remove from household'**
  String get peopleMemberRemovalAction;

  /// No description provided for @peopleRevokeInviteTitle.
  ///
  /// In en, this message translates to:
  /// **'Revoke invite?'**
  String get peopleRevokeInviteTitle;

  /// No description provided for @peopleRevokeInviteBody.
  ///
  /// In en, this message translates to:
  /// **'Revoke the invite for {email}?'**
  String peopleRevokeInviteBody(String email);

  /// No description provided for @peopleRevokeInviteConfirm.
  ///
  /// In en, this message translates to:
  /// **'Revoke invite'**
  String get peopleRevokeInviteConfirm;

  /// No description provided for @peopleSaveError.
  ///
  /// In en, this message translates to:
  /// **'Could not save changes. Try again.'**
  String get peopleSaveError;

  /// No description provided for @peopleRemoveError.
  ///
  /// In en, this message translates to:
  /// **'Could not remove this contact.'**
  String get peopleRemoveError;

  /// No description provided for @peopleRemoveVetLinkedError.
  ///
  /// In en, this message translates to:
  /// **'Remove the vet from your pets first, or mark this contact inactive.'**
  String get peopleRemoveVetLinkedError;

  /// No description provided for @peopleKindInferredPerson.
  ///
  /// In en, this message translates to:
  /// **'Shown as a person'**
  String get peopleKindInferredPerson;

  /// No description provided for @peopleKindInferredOrganisation.
  ///
  /// In en, this message translates to:
  /// **'Shown as a business'**
  String get peopleKindInferredOrganisation;

  /// No description provided for @peopleKindChange.
  ///
  /// In en, this message translates to:
  /// **'Change'**
  String get peopleKindChange;

  /// No description provided for @peopleWorksAtLabel.
  ///
  /// In en, this message translates to:
  /// **'Works at'**
  String get peopleWorksAtLabel;

  /// No description provided for @peopleWorksAtNone.
  ///
  /// In en, this message translates to:
  /// **'Not linked to a practice'**
  String get peopleWorksAtNone;

  /// No description provided for @peopleAddContactDetailsExpand.
  ///
  /// In en, this message translates to:
  /// **'Add phone, email, address'**
  String get peopleAddContactDetailsExpand;

  /// No description provided for @peopleWorksAtLine.
  ///
  /// In en, this message translates to:
  /// **'Works at {name}'**
  String peopleWorksAtLine(String name);

  /// No description provided for @peopleStatusInactive.
  ///
  /// In en, this message translates to:
  /// **'Inactive'**
  String get peopleStatusInactive;

  /// No description provided for @peopleStatusActive.
  ///
  /// In en, this message translates to:
  /// **'Active'**
  String get peopleStatusActive;

  /// No description provided for @peopleStatusNeedsReview.
  ///
  /// In en, this message translates to:
  /// **'Needs review'**
  String get peopleStatusNeedsReview;

  /// No description provided for @peopleAccessUntil.
  ///
  /// In en, this message translates to:
  /// **'Access until {date}'**
  String peopleAccessUntil(String date);

  /// No description provided for @peopleCardLookingAfter.
  ///
  /// In en, this message translates to:
  /// **'Looking after pets · {startsOn}–{endsOn}'**
  String peopleCardLookingAfter(String startsOn, String endsOn);

  /// No description provided for @peopleActionCall.
  ///
  /// In en, this message translates to:
  /// **'Call'**
  String get peopleActionCall;

  /// No description provided for @peopleActionMessage.
  ///
  /// In en, this message translates to:
  /// **'Message'**
  String get peopleActionMessage;

  /// No description provided for @peopleActionEmail.
  ///
  /// In en, this message translates to:
  /// **'Email'**
  String get peopleActionEmail;

  /// No description provided for @peopleActionDirections.
  ///
  /// In en, this message translates to:
  /// **'Directions'**
  String get peopleActionDirections;

  /// No description provided for @peoplePickerPlaceholder.
  ///
  /// In en, this message translates to:
  /// **'Choose someone'**
  String get peoplePickerPlaceholder;

  /// No description provided for @peoplePickerTitle.
  ///
  /// In en, this message translates to:
  /// **'Choose a contact'**
  String get peoplePickerTitle;

  /// No description provided for @peoplePickerFieldLabel.
  ///
  /// In en, this message translates to:
  /// **'Contact'**
  String get peoplePickerFieldLabel;

  /// No description provided for @peoplePickerEmptyVets.
  ///
  /// In en, this message translates to:
  /// **'No vets in your contacts yet. Type a name to add one.'**
  String get peoplePickerEmptyVets;

  /// No description provided for @peoplePickerEmptyGeneric.
  ///
  /// In en, this message translates to:
  /// **'Nobody to choose from yet. Type a name to add someone.'**
  String get peoplePickerEmptyGeneric;

  /// No description provided for @peoplePickerNone.
  ///
  /// In en, this message translates to:
  /// **'None'**
  String get peoplePickerNone;

  /// No description provided for @peoplePickerSearchHint.
  ///
  /// In en, this message translates to:
  /// **'Search people and roles'**
  String get peoplePickerSearchHint;

  /// No description provided for @peoplePickerCurrentSelection.
  ///
  /// In en, this message translates to:
  /// **'Current selection'**
  String get peoplePickerCurrentSelection;

  /// No description provided for @peoplePickerHouseholdMembersSection.
  ///
  /// In en, this message translates to:
  /// **'Household members'**
  String get peoplePickerHouseholdMembersSection;

  /// No description provided for @peoplePickerContactsSection.
  ///
  /// In en, this message translates to:
  /// **'Contacts'**
  String get peoplePickerContactsSection;

  /// No description provided for @peoplePickerAddQuery.
  ///
  /// In en, this message translates to:
  /// **'Add \"{query}\"'**
  String peoplePickerAddQuery(String query);

  /// No description provided for @peoplePickerUseWithoutSaving.
  ///
  /// In en, this message translates to:
  /// **'Use \"{query}\" without saving'**
  String peoplePickerUseWithoutSaving(String query);

  /// No description provided for @peoplePickerQuickAddTitle.
  ///
  /// In en, this message translates to:
  /// **'Quick add contact'**
  String get peoplePickerQuickAddTitle;

  /// No description provided for @peoplePickerQuickAddSave.
  ///
  /// In en, this message translates to:
  /// **'Save contact'**
  String get peoplePickerQuickAddSave;

  /// No description provided for @peopleGroupCarers.
  ///
  /// In en, this message translates to:
  /// **'Trusted carers'**
  String get peopleGroupCarers;

  /// No description provided for @peopleGroupProfessionals.
  ///
  /// In en, this message translates to:
  /// **'Pet professionals'**
  String get peopleGroupProfessionals;

  /// No description provided for @peopleHubSelectSomeone.
  ///
  /// In en, this message translates to:
  /// **'Select someone to see their details'**
  String get peopleHubSelectSomeone;

  /// No description provided for @peopleHubSearchHint.
  ///
  /// In en, this message translates to:
  /// **'Search people, roles, pets…'**
  String get peopleHubSearchHint;

  /// No description provided for @peoplePendingInvitesSection.
  ///
  /// In en, this message translates to:
  /// **'Pending invites'**
  String get peoplePendingInvitesSection;

  /// No description provided for @peopleInactiveSection.
  ///
  /// In en, this message translates to:
  /// **'Inactive ({count})'**
  String peopleInactiveSection(int count);

  /// No description provided for @peopleFilterGroupLabel.
  ///
  /// In en, this message translates to:
  /// **'Group'**
  String get peopleFilterGroupLabel;

  /// No description provided for @peopleFilterPetLabel.
  ///
  /// In en, this message translates to:
  /// **'Pet'**
  String get peopleFilterPetLabel;

  /// No description provided for @peopleMemberYou.
  ///
  /// In en, this message translates to:
  /// **'You'**
  String get peopleMemberYou;

  /// No description provided for @peoplePendingInviteLine.
  ///
  /// In en, this message translates to:
  /// **'{email} · Invited'**
  String peoplePendingInviteLine(String email);

  /// No description provided for @peopleHouseholdMemberPets.
  ///
  /// In en, this message translates to:
  /// **'Owns {owns} · Shares {shares}'**
  String peopleHouseholdMemberPets(String owns, String shares);

  /// No description provided for @peopleRelationshipPrimaryVet.
  ///
  /// In en, this message translates to:
  /// **'Primary vet'**
  String get peopleRelationshipPrimaryVet;

  /// No description provided for @peopleRelationshipOutOfHoursVet.
  ///
  /// In en, this message translates to:
  /// **'Out-of-hours vet'**
  String get peopleRelationshipOutOfHoursVet;

  /// No description provided for @peopleRelationshipEmergencyContact.
  ///
  /// In en, this message translates to:
  /// **'Emergency contact'**
  String get peopleRelationshipEmergencyContact;

  /// No description provided for @peopleRelationshipCareProvider.
  ///
  /// In en, this message translates to:
  /// **'Provides care'**
  String get peopleRelationshipCareProvider;

  /// No description provided for @peopleRelationshipOther.
  ///
  /// In en, this message translates to:
  /// **'Other link'**
  String get peopleRelationshipOther;

  /// No description provided for @peopleAroundPetTitle.
  ///
  /// In en, this message translates to:
  /// **'People around {petName}'**
  String peopleAroundPetTitle(String petName);

  /// No description provided for @peopleGroupAtHome.
  ///
  /// In en, this message translates to:
  /// **'At home'**
  String get peopleGroupAtHome;

  /// No description provided for @peopleGroupVets.
  ///
  /// In en, this message translates to:
  /// **'Vets'**
  String get peopleGroupVets;

  /// No description provided for @peopleGroupEmergencyContacts.
  ///
  /// In en, this message translates to:
  /// **'Emergency contacts'**
  String get peopleGroupEmergencyContacts;

  /// No description provided for @peopleGroupPetProfessionals.
  ///
  /// In en, this message translates to:
  /// **'Pet professionals'**
  String get peopleGroupPetProfessionals;

  /// No description provided for @peopleParentOf.
  ///
  /// In en, this message translates to:
  /// **'Parent of {petName}'**
  String peopleParentOf(String petName);

  /// No description provided for @peopleCallPerson.
  ///
  /// In en, this message translates to:
  /// **'Call {name}'**
  String peopleCallPerson(String name);

  /// No description provided for @peopleAddSomeonePet.
  ///
  /// In en, this message translates to:
  /// **'+ Add someone'**
  String get peopleAddSomeonePet;

  /// No description provided for @peoplePetEmergencyManage.
  ///
  /// In en, this message translates to:
  /// **'Manage'**
  String get peoplePetEmergencyManage;

  /// No description provided for @peoplePetEmergencyManageTitle.
  ///
  /// In en, this message translates to:
  /// **'Emergency contacts'**
  String get peoplePetEmergencyManageTitle;

  /// No description provided for @peoplePetAddPrimaryVet.
  ///
  /// In en, this message translates to:
  /// **'Add {petName}\'s vet'**
  String peoplePetAddPrimaryVet(String petName);

  /// No description provided for @peoplePetAddOutOfHoursVet.
  ///
  /// In en, this message translates to:
  /// **'Add {petName}\'s out-of-hours vet'**
  String peoplePetAddOutOfHoursVet(String petName);

  /// No description provided for @peoplePetAddEmergencyContact.
  ///
  /// In en, this message translates to:
  /// **'Add emergency contact'**
  String get peoplePetAddEmergencyContact;

  /// No description provided for @peopleReorderUp.
  ///
  /// In en, this message translates to:
  /// **'Move up'**
  String get peopleReorderUp;

  /// No description provided for @peopleReorderDown.
  ///
  /// In en, this message translates to:
  /// **'Move down'**
  String get peopleReorderDown;

  /// No description provided for @peopleDetailTabOverview.
  ///
  /// In en, this message translates to:
  /// **'Overview'**
  String get peopleDetailTabOverview;

  /// No description provided for @peopleDetailTabPetsAccess.
  ///
  /// In en, this message translates to:
  /// **'Pets & access'**
  String get peopleDetailTabPetsAccess;

  /// No description provided for @peopleDetailTabRelatedCare.
  ///
  /// In en, this message translates to:
  /// **'Related care'**
  String get peopleDetailTabRelatedCare;

  /// No description provided for @peopleDetailTabNotes.
  ///
  /// In en, this message translates to:
  /// **'Notes'**
  String get peopleDetailTabNotes;

  /// No description provided for @peopleDetailLinkedAccount.
  ///
  /// In en, this message translates to:
  /// **'Has an AgathaTrack account'**
  String get peopleDetailLinkedAccount;

  /// No description provided for @peopleDetailNextUpTitle.
  ///
  /// In en, this message translates to:
  /// **'Next up'**
  String get peopleDetailNextUpTitle;

  /// No description provided for @peopleDetailStaffAt.
  ///
  /// In en, this message translates to:
  /// **'People at {name}'**
  String peopleDetailStaffAt(String name);

  /// No description provided for @peopleDetailNotesPreviewTitle.
  ///
  /// In en, this message translates to:
  /// **'Notes'**
  String get peopleDetailNotesPreviewTitle;

  /// No description provided for @peopleDetailLinkToPet.
  ///
  /// In en, this message translates to:
  /// **'Link to a pet'**
  String get peopleDetailLinkToPet;

  /// No description provided for @peopleDetailLinkPetTitle.
  ///
  /// In en, this message translates to:
  /// **'Link to a pet'**
  String get peopleDetailLinkPetTitle;

  /// No description provided for @peopleDetailLinkPetChooseKind.
  ///
  /// In en, this message translates to:
  /// **'How are they linked?'**
  String get peopleDetailLinkPetChooseKind;

  /// No description provided for @peopleDetailLinkPetKindRequired.
  ///
  /// In en, this message translates to:
  /// **'Choose how they\'re linked to continue.'**
  String get peopleDetailLinkPetKindRequired;

  /// No description provided for @peopleDetailRelatedCareHistory.
  ///
  /// In en, this message translates to:
  /// **'{count, plural, =1{1 past visit} other{{count} past visits}}'**
  String peopleDetailRelatedCareHistory(int count);

  /// No description provided for @peopleDetailHouseholdNoteLabel.
  ///
  /// In en, this message translates to:
  /// **'Household note'**
  String get peopleDetailHouseholdNoteLabel;

  /// No description provided for @peopleDetailHouseholdNoteHelper.
  ///
  /// In en, this message translates to:
  /// **'Visible to your household.'**
  String get peopleDetailHouseholdNoteHelper;

  /// No description provided for @peopleDetailSaveNotes.
  ///
  /// In en, this message translates to:
  /// **'Save'**
  String get peopleDetailSaveNotes;

  /// No description provided for @peopleDetailNotesSaved.
  ///
  /// In en, this message translates to:
  /// **'Notes saved'**
  String get peopleDetailNotesSaved;

  /// No description provided for @peopleDetailAccessCoParent.
  ///
  /// In en, this message translates to:
  /// **'Co-parent'**
  String get peopleDetailAccessCoParent;

  /// No description provided for @peopleDetailAccessCanLogCare.
  ///
  /// In en, this message translates to:
  /// **'Can log care'**
  String get peopleDetailAccessCanLogCare;

  /// No description provided for @peopleDetailPendingInviteBody.
  ///
  /// In en, this message translates to:
  /// **'Waiting for them to accept your invite.'**
  String get peopleDetailPendingInviteBody;

  /// No description provided for @peopleDetailPendingPets.
  ///
  /// In en, this message translates to:
  /// **'Pets in this invite'**
  String get peopleDetailPendingPets;

  /// No description provided for @peopleDetailRevokeInEdit.
  ///
  /// In en, this message translates to:
  /// **'To revoke this invite, open Edit.'**
  String get peopleDetailRevokeInEdit;

  /// No description provided for @peopleDangerZoneTitle.
  ///
  /// In en, this message translates to:
  /// **'Danger zone'**
  String get peopleDangerZoneTitle;

  /// No description provided for @peopleRemoveContactTitle.
  ///
  /// In en, this message translates to:
  /// **'Remove contact?'**
  String get peopleRemoveContactTitle;

  /// No description provided for @peopleRemoveContactBody.
  ///
  /// In en, this message translates to:
  /// **'Remove {name} from your directory? Care history on pets is kept.'**
  String peopleRemoveContactBody(String name);

  /// No description provided for @peopleRemoveContactConfirm.
  ///
  /// In en, this message translates to:
  /// **'Remove contact'**
  String get peopleRemoveContactConfirm;

  /// No description provided for @peopleAddStepIdentity.
  ///
  /// In en, this message translates to:
  /// **'Who are you adding?'**
  String get peopleAddStepIdentity;

  /// No description provided for @peopleAddStepRelationship.
  ///
  /// In en, this message translates to:
  /// **'How do they help?'**
  String get peopleAddStepRelationship;

  /// No description provided for @peopleAddDedupeTitle.
  ///
  /// In en, this message translates to:
  /// **'Already in your directory?'**
  String get peopleAddDedupeTitle;

  /// No description provided for @peopleAddDedupeEmpty.
  ///
  /// In en, this message translates to:
  /// **'No close matches — you can continue.'**
  String get peopleAddDedupeEmpty;

  /// No description provided for @peopleAddDedupeHint.
  ///
  /// In en, this message translates to:
  /// **'If you see the right person above, open them from the People list instead.'**
  String get peopleAddDedupeHint;

  /// No description provided for @peopleAddAppAccessTitle.
  ///
  /// In en, this message translates to:
  /// **'Offer app access?'**
  String get peopleAddAppAccessTitle;

  /// No description provided for @peopleAddAppAccessBody.
  ///
  /// In en, this message translates to:
  /// **'You can invite them to share pets in the app, or finish without inviting now.'**
  String get peopleAddAppAccessBody;

  /// No description provided for @peopleAddAppAccessSkip.
  ///
  /// In en, this message translates to:
  /// **'Not now'**
  String get peopleAddAppAccessSkip;

  /// No description provided for @peopleAddAppAccessContinue.
  ///
  /// In en, this message translates to:
  /// **'Invite'**
  String get peopleAddAppAccessContinue;

  /// No description provided for @peopleAddPersonSave.
  ///
  /// In en, this message translates to:
  /// **'Save person'**
  String get peopleAddPersonSave;

  /// No description provided for @peopleContactSavedInviteFailed.
  ///
  /// In en, this message translates to:
  /// **'Contact saved. The household invitation was not sent.'**
  String get peopleContactSavedInviteFailed;

  /// No description provided for @peopleRetryHouseholdInvite.
  ///
  /// In en, this message translates to:
  /// **'Retry invitation'**
  String get peopleRetryHouseholdInvite;

  /// No description provided for @peopleOpenSavedContact.
  ///
  /// In en, this message translates to:
  /// **'Open contact'**
  String get peopleOpenSavedContact;

  /// No description provided for @peopleAddRolesRequired.
  ///
  /// In en, this message translates to:
  /// **'Choose at least one role to continue.'**
  String get peopleAddRolesRequired;

  /// No description provided for @peopleAddStepWhoTitle.
  ///
  /// In en, this message translates to:
  /// **'Who would you like to add?'**
  String get peopleAddStepWhoTitle;

  /// No description provided for @peopleAddStepProgress.
  ///
  /// In en, this message translates to:
  /// **'Step {step} of 5'**
  String peopleAddStepProgress(int step);

  /// No description provided for @peopleAddTileHousehold.
  ///
  /// In en, this message translates to:
  /// **'Someone at home'**
  String get peopleAddTileHousehold;

  /// No description provided for @peopleAddTileHouseholdHelper.
  ///
  /// In en, this message translates to:
  /// **'Lives with you and shares your pets\' everyday life.'**
  String get peopleAddTileHouseholdHelper;

  /// No description provided for @peopleAddTileCarer.
  ///
  /// In en, this message translates to:
  /// **'A trusted carer'**
  String get peopleAddTileCarer;

  /// No description provided for @peopleAddTileCarerHelper.
  ///
  /// In en, this message translates to:
  /// **'A friend, relative or pet sitter who sometimes looks after them.'**
  String get peopleAddTileCarerHelper;

  /// No description provided for @peopleAddTileProfessional.
  ///
  /// In en, this message translates to:
  /// **'A pet professional'**
  String get peopleAddTileProfessional;

  /// No description provided for @peopleAddTileProfessionalHelper.
  ///
  /// In en, this message translates to:
  /// **'Vet, groomer, walker, trainer…'**
  String get peopleAddTileProfessionalHelper;

  /// No description provided for @peopleAddTileOrganisation.
  ///
  /// In en, this message translates to:
  /// **'An organisation'**
  String get peopleAddTileOrganisation;

  /// No description provided for @peopleAddTileOrganisationHelper.
  ///
  /// In en, this message translates to:
  /// **'Clinic, grooming salon, boarding, daycare…'**
  String get peopleAddTileOrganisationHelper;

  /// No description provided for @peopleAddStepAbout.
  ///
  /// In en, this message translates to:
  /// **'About them'**
  String get peopleAddStepAbout;

  /// No description provided for @peopleAddStepPets.
  ///
  /// In en, this message translates to:
  /// **'Which pets?'**
  String get peopleAddStepPets;

  /// No description provided for @peopleAddStepReview.
  ///
  /// In en, this message translates to:
  /// **'Review'**
  String get peopleAddStepReview;

  /// No description provided for @peopleAddNext.
  ///
  /// In en, this message translates to:
  /// **'Continue'**
  String get peopleAddNext;

  /// No description provided for @peopleAddBack.
  ///
  /// In en, this message translates to:
  /// **'Back'**
  String get peopleAddBack;

  /// No description provided for @peopleAddOpenExisting.
  ///
  /// In en, this message translates to:
  /// **'Open'**
  String get peopleAddOpenExisting;

  /// No description provided for @peopleAddAppAccessShare.
  ///
  /// In en, this message translates to:
  /// **'Share pets in the app'**
  String get peopleAddAppAccessShare;

  /// No description provided for @peopleAddAppAccessAbsence.
  ///
  /// In en, this message translates to:
  /// **'Invite for an absence'**
  String get peopleAddAppAccessAbsence;

  /// No description provided for @peopleAddAppAccessHousehold.
  ///
  /// In en, this message translates to:
  /// **'Invite to a household'**
  String get peopleAddAppAccessHousehold;

  /// No description provided for @peopleAddHouseholdName.
  ///
  /// In en, this message translates to:
  /// **'Household name'**
  String get peopleAddHouseholdName;

  /// No description provided for @peopleHouseholdPetReviewTitle.
  ///
  /// In en, this message translates to:
  /// **'Pets in this household'**
  String get peopleHouseholdPetReviewTitle;

  /// No description provided for @peopleHouseholdPetReviewBody.
  ///
  /// In en, this message translates to:
  /// **'Choose which of your pets belong in this household. You can change this later.'**
  String get peopleHouseholdPetReviewBody;

  /// No description provided for @peopleHouseholdMembersTitle.
  ///
  /// In en, this message translates to:
  /// **'Members'**
  String get peopleHouseholdMembersTitle;

  /// No description provided for @peopleHouseholdPetsTitle.
  ///
  /// In en, this message translates to:
  /// **'Pets'**
  String get peopleHouseholdPetsTitle;

  /// No description provided for @peopleHouseholdPetOwnerYou.
  ///
  /// In en, this message translates to:
  /// **'You own this pet'**
  String get peopleHouseholdPetOwnerYou;

  /// No description provided for @peopleHouseholdPetOtherOwner.
  ///
  /// In en, this message translates to:
  /// **'Owned by another household member'**
  String get peopleHouseholdPetOtherOwner;

  /// No description provided for @peopleHouseholdPendingInvitesTitle.
  ///
  /// In en, this message translates to:
  /// **'Pending invites'**
  String get peopleHouseholdPendingInvitesTitle;

  /// No description provided for @peopleHouseholdRevokeInvite.
  ///
  /// In en, this message translates to:
  /// **'Revoke'**
  String get peopleHouseholdRevokeInvite;

  /// No description provided for @peopleHouseholdInviteMemberTitle.
  ///
  /// In en, this message translates to:
  /// **'Invite member'**
  String get peopleHouseholdInviteMemberTitle;

  /// No description provided for @peopleHouseholdInviteMemberAction.
  ///
  /// In en, this message translates to:
  /// **'Invite member'**
  String get peopleHouseholdInviteMemberAction;

  /// No description provided for @peopleHouseholdInviteTierLabel.
  ///
  /// In en, this message translates to:
  /// **'Access'**
  String get peopleHouseholdInviteTierLabel;

  /// No description provided for @peopleHouseholdInviteOrganiserLabel.
  ///
  /// In en, this message translates to:
  /// **'Household organiser'**
  String get peopleHouseholdInviteOrganiserLabel;

  /// No description provided for @peopleHouseholdInviteAdultConfirm.
  ///
  /// In en, this message translates to:
  /// **'They are 18 or over'**
  String get peopleHouseholdInviteAdultConfirm;

  /// No description provided for @peopleHouseholdInviteSent.
  ///
  /// In en, this message translates to:
  /// **'Invitation sent'**
  String get peopleHouseholdInviteSent;

  /// No description provided for @peopleHouseholdRenameTitle.
  ///
  /// In en, this message translates to:
  /// **'Rename household'**
  String get peopleHouseholdRenameTitle;

  /// No description provided for @peopleHouseholdLeaveTitle.
  ///
  /// In en, this message translates to:
  /// **'Leave household?'**
  String get peopleHouseholdLeaveTitle;

  /// No description provided for @peopleHouseholdLeaveBody.
  ///
  /// In en, this message translates to:
  /// **'You will lose household access. Other access may remain.'**
  String get peopleHouseholdLeaveBody;

  /// No description provided for @peopleHouseholdLeaveAction.
  ///
  /// In en, this message translates to:
  /// **'Leave household'**
  String get peopleHouseholdLeaveAction;

  /// No description provided for @peopleHouseholdSuccessorLabel.
  ///
  /// In en, this message translates to:
  /// **'Successor organiser'**
  String get peopleHouseholdSuccessorLabel;

  /// No description provided for @peopleHouseholdInviteLandingTitle.
  ///
  /// In en, this message translates to:
  /// **'Join {householdName}?'**
  String peopleHouseholdInviteLandingTitle(String householdName);

  /// No description provided for @peopleHouseholdInviteLandingBody.
  ///
  /// In en, this message translates to:
  /// **'{inviterName} invited you as {tier}.'**
  String peopleHouseholdInviteLandingBody(String inviterName, String tier);

  /// No description provided for @peopleHouseholdInviteAccept.
  ///
  /// In en, this message translates to:
  /// **'Accept invitation'**
  String get peopleHouseholdInviteAccept;

  /// No description provided for @peopleHouseholdInviteDecline.
  ///
  /// In en, this message translates to:
  /// **'Decline'**
  String get peopleHouseholdInviteDecline;

  /// No description provided for @peopleHouseholdInviteLoadFailed.
  ///
  /// In en, this message translates to:
  /// **'Could not load this invitation. Try again.'**
  String get peopleHouseholdInviteLoadFailed;

  /// No description provided for @peopleAddPetsEmpty.
  ///
  /// In en, this message translates to:
  /// **'No pets to link yet.'**
  String get peopleAddPetsEmpty;

  /// No description provided for @peopleAddPetLinkKind.
  ///
  /// In en, this message translates to:
  /// **'How they help with this pet'**
  String get peopleAddPetLinkKind;

  /// No description provided for @peopleAddEmergencyContact.
  ///
  /// In en, this message translates to:
  /// **'Emergency contact for this pet'**
  String get peopleAddEmergencyContact;

  /// No description provided for @peopleSaveValidationError.
  ///
  /// In en, this message translates to:
  /// **'Check the details and try again.'**
  String get peopleSaveValidationError;

  /// No description provided for @careAgendaToday.
  ///
  /// In en, this message translates to:
  /// **'Today'**
  String get careAgendaToday;

  /// No description provided for @careAgendaDueSoon.
  ///
  /// In en, this message translates to:
  /// **'Due soon'**
  String get careAgendaDueSoon;

  /// No description provided for @careAgendaUpcoming.
  ///
  /// In en, this message translates to:
  /// **'Upcoming ({count})'**
  String careAgendaUpcoming(int count);

  /// No description provided for @careAgendaTodaysList.
  ///
  /// In en, this message translates to:
  /// **'Today\'s list'**
  String get careAgendaTodaysList;

  /// No description provided for @careAgendaMorning.
  ///
  /// In en, this message translates to:
  /// **'Morning'**
  String get careAgendaMorning;

  /// No description provided for @careAgendaAfternoon.
  ///
  /// In en, this message translates to:
  /// **'Afternoon'**
  String get careAgendaAfternoon;

  /// No description provided for @careAgendaEvening.
  ///
  /// In en, this message translates to:
  /// **'Evening'**
  String get careAgendaEvening;

  /// No description provided for @careAgendaAnytime.
  ///
  /// In en, this message translates to:
  /// **'Anytime'**
  String get careAgendaAnytime;

  /// No description provided for @careAgendaNothingDueToday.
  ///
  /// In en, this message translates to:
  /// **'Nothing due today'**
  String get careAgendaNothingDueToday;

  /// No description provided for @careAgendaOrientation.
  ///
  /// In en, this message translates to:
  /// **'{overdue} overdue · {today} due today'**
  String careAgendaOrientation(int overdue, int today);

  /// No description provided for @careNavAttentionBadgeSemantics.
  ///
  /// In en, this message translates to:
  /// **'{count, plural, =1{Care: 1 item due or overdue today} other{Care: {count} items due or overdue today}}'**
  String careNavAttentionBadgeSemantics(int count);

  /// No description provided for @careAgendaShowUpcoming.
  ///
  /// In en, this message translates to:
  /// **'Show upcoming care'**
  String get careAgendaShowUpcoming;

  /// No description provided for @careAgendaHideUpcoming.
  ///
  /// In en, this message translates to:
  /// **'Hide upcoming care'**
  String get careAgendaHideUpcoming;

  /// No description provided for @careAgendaCoordinationMessage.
  ///
  /// In en, this message translates to:
  /// **'Each pet\'s care for {date} is listed separately — open a pet to review.'**
  String careAgendaCoordinationMessage(String date);

  /// No description provided for @careAgendaCoordinationPetLink.
  ///
  /// In en, this message translates to:
  /// **'{petName}\'s care'**
  String careAgendaCoordinationPetLink(String petName);

  /// No description provided for @careStackCount.
  ///
  /// In en, this message translates to:
  /// **'{count, plural, =1{1 not recorded} other{{count} not recorded}}'**
  String careStackCount(int count);

  /// No description provided for @careOverdueCount.
  ///
  /// In en, this message translates to:
  /// **'{count, plural, =1{1 overdue} other{{count} overdue}}'**
  String careOverdueCount(int count);

  /// No description provided for @careMissedMixed.
  ///
  /// In en, this message translates to:
  /// **'{overdue} overdue · {notRecorded} not recorded'**
  String careMissedMixed(int overdue, int notRecorded);

  /// No description provided for @careDoneAt.
  ///
  /// In en, this message translates to:
  /// **'Done · {time}'**
  String careDoneAt(String time);

  /// No description provided for @careStatusNotRecorded.
  ///
  /// In en, this message translates to:
  /// **'Not recorded'**
  String get careStatusNotRecorded;

  /// No description provided for @careStatusNotRecordedOpen.
  ///
  /// In en, this message translates to:
  /// **'Not recorded (open)'**
  String get careStatusNotRecordedOpen;

  /// No description provided for @careStatusNotRecordedClosedMarker.
  ///
  /// In en, this message translates to:
  /// **'closed'**
  String get careStatusNotRecordedClosedMarker;

  /// No description provided for @careClosedNotRecordedBody.
  ///
  /// In en, this message translates to:
  /// **'This scheduled care was closed automatically. Record when it was given, or mark it as skipped if you chose not to give it.'**
  String get careClosedNotRecordedBody;

  /// No description provided for @careRecordAsGivenHint.
  ///
  /// In en, this message translates to:
  /// **'Choose the day it was given. Future dates are not allowed.'**
  String get careRecordAsGivenHint;

  /// No description provided for @careConfirmSkipTitle.
  ///
  /// In en, this message translates to:
  /// **'Mark as skipped?'**
  String get careConfirmSkipTitle;

  /// No description provided for @careConfirmSkipBody.
  ///
  /// In en, this message translates to:
  /// **'This will record that you chose not to give this scheduled care.'**
  String get careConfirmSkipBody;

  /// No description provided for @careConfirmSkipAction.
  ///
  /// In en, this message translates to:
  /// **'Mark as skipped'**
  String get careConfirmSkipAction;

  /// No description provided for @careCompletedOnFuture.
  ///
  /// In en, this message translates to:
  /// **'Choose today or an earlier date.'**
  String get careCompletedOnFuture;

  /// No description provided for @careStackMarkedDonePartial.
  ///
  /// In en, this message translates to:
  /// **'{changed} marked done · {ignored} already closed'**
  String careStackMarkedDonePartial(int changed, int ignored);

  /// No description provided for @careStackSkippedPartial.
  ///
  /// In en, this message translates to:
  /// **'{changed} skipped · {ignored} already closed'**
  String careStackSkippedPartial(int changed, int ignored);

  /// No description provided for @careStatusComingUp.
  ///
  /// In en, this message translates to:
  /// **'Coming up'**
  String get careStatusComingUp;

  /// No description provided for @careStatusDue.
  ///
  /// In en, this message translates to:
  /// **'Due'**
  String get careStatusDue;

  /// No description provided for @careMarkDoneLabel.
  ///
  /// In en, this message translates to:
  /// **'Mark {name} as done'**
  String careMarkDoneLabel(String name);

  /// No description provided for @careDoneSnackbar.
  ///
  /// In en, this message translates to:
  /// **'{name} done'**
  String careDoneSnackbar(String name);

  /// No description provided for @careNextDate.
  ///
  /// In en, this message translates to:
  /// **'Next: {date}'**
  String careNextDate(String date);

  /// No description provided for @careNextStays.
  ///
  /// In en, this message translates to:
  /// **'Next stays {dateOrTime}'**
  String careNextStays(String dateOrTime);

  /// No description provided for @careItemManageNotAllowed.
  ///
  /// In en, this message translates to:
  /// **'You can log care here, but not add or change it.'**
  String get careItemManageNotAllowed;

  /// No description provided for @careAlreadyUpdated.
  ///
  /// In en, this message translates to:
  /// **'Already updated'**
  String get careAlreadyUpdated;

  /// No description provided for @careMarkAllDone.
  ///
  /// In en, this message translates to:
  /// **'Mark all as done'**
  String get careMarkAllDone;

  /// No description provided for @careSkipAll.
  ///
  /// In en, this message translates to:
  /// **'Skip all'**
  String get careSkipAll;

  /// No description provided for @careItemBulkSelectionMode.
  ///
  /// In en, this message translates to:
  /// **'Select'**
  String get careItemBulkSelectionMode;

  /// No description provided for @careBulkMarkDoneCount.
  ///
  /// In en, this message translates to:
  /// **'{count, plural, =1{Mark 1 as done} other{Mark {count} as done}}'**
  String careBulkMarkDoneCount(int count);

  /// No description provided for @careBulkSkipCount.
  ///
  /// In en, this message translates to:
  /// **'{count, plural, =1{Skip 1} other{Skip {count}}}'**
  String careBulkSkipCount(int count);

  /// No description provided for @careBulkMarkedDoneCount.
  ///
  /// In en, this message translates to:
  /// **'{count, plural, =1{1 marked done} other{{count} marked done}}'**
  String careBulkMarkedDoneCount(int count);

  /// No description provided for @careBulkSkippedCount.
  ///
  /// In en, this message translates to:
  /// **'{count, plural, =1{1 skipped} other{{count} skipped}}'**
  String careBulkSkippedCount(int count);

  /// No description provided for @occurrenceLaterToday.
  ///
  /// In en, this message translates to:
  /// **'Later today'**
  String get occurrenceLaterToday;

  /// No description provided for @careShowCountMore.
  ///
  /// In en, this message translates to:
  /// **'Show {count} more'**
  String careShowCountMore(int count);

  /// No description provided for @careShowLess.
  ///
  /// In en, this message translates to:
  /// **'Show less'**
  String get careShowLess;

  /// No description provided for @careMarkDateTimeDone.
  ///
  /// In en, this message translates to:
  /// **'Mark {when} as done'**
  String careMarkDateTimeDone(String when);

  /// No description provided for @careSkipDateTime.
  ///
  /// In en, this message translates to:
  /// **'Skip {when}'**
  String careSkipDateTime(String when);

  /// No description provided for @careRecordAsDone.
  ///
  /// In en, this message translates to:
  /// **'Record as done'**
  String get careRecordAsDone;

  /// No description provided for @occurrenceAboutItem.
  ///
  /// In en, this message translates to:
  /// **'About this care item'**
  String get occurrenceAboutItem;

  /// No description provided for @occurrenceGone.
  ///
  /// In en, this message translates to:
  /// **'This date no longer exists'**
  String get occurrenceGone;

  /// No description provided for @careRowOpensDate.
  ///
  /// In en, this message translates to:
  /// **'Opens this date.'**
  String get careRowOpensDate;

  /// No description provided for @careRowOpensItem.
  ///
  /// In en, this message translates to:
  /// **'Opens the care item.'**
  String get careRowOpensItem;

  /// No description provided for @careChangeDate.
  ///
  /// In en, this message translates to:
  /// **'Change date'**
  String get careChangeDate;

  /// No description provided for @careUndoDateChange.
  ///
  /// In en, this message translates to:
  /// **'Undo date change'**
  String get careUndoDateChange;

  /// No description provided for @careCommandFailed.
  ///
  /// In en, this message translates to:
  /// **'Couldn\'t save. Try again.'**
  String get careCommandFailed;

  /// No description provided for @careRetry.
  ///
  /// In en, this message translates to:
  /// **'Retry'**
  String get careRetry;

  /// No description provided for @careEarlyCompletionBody.
  ///
  /// In en, this message translates to:
  /// **'Planned for {date}. Mark it as done today?'**
  String careEarlyCompletionBody(String date);

  /// No description provided for @careNextStaysChange.
  ///
  /// In en, this message translates to:
  /// **'Change'**
  String get careNextStaysChange;

  /// No description provided for @carePlanAnotherDate.
  ///
  /// In en, this message translates to:
  /// **'Plan another date'**
  String get carePlanAnotherDate;

  /// No description provided for @careAddBoosterDate.
  ///
  /// In en, this message translates to:
  /// **'+ Add a booster date'**
  String get careAddBoosterDate;

  /// No description provided for @careRemoveBoosterDate.
  ///
  /// In en, this message translates to:
  /// **'Remove booster date {date}'**
  String careRemoveBoosterDate(String date);

  /// No description provided for @careOccurrenceMenuTooltip.
  ///
  /// In en, this message translates to:
  /// **'More actions for this date'**
  String get careOccurrenceMenuTooltip;

  /// No description provided for @careSkip.
  ///
  /// In en, this message translates to:
  /// **'Skip'**
  String get careSkip;

  /// No description provided for @careWeightRequiredHint.
  ///
  /// In en, this message translates to:
  /// **'Enter the weight to mark it as done'**
  String get careWeightRequiredHint;

  /// No description provided for @careWeightFieldLabelUnit.
  ///
  /// In en, this message translates to:
  /// **'Weight ({unit})'**
  String careWeightFieldLabelUnit(String unit);

  /// No description provided for @careSkipWeighInTitle.
  ///
  /// In en, this message translates to:
  /// **'Skip this weigh-in?'**
  String get careSkipWeighInTitle;

  /// No description provided for @careSkipReasonOptional.
  ///
  /// In en, this message translates to:
  /// **'Reason (optional)'**
  String get careSkipReasonOptional;

  /// No description provided for @careSkipReasonCouldNotWeigh.
  ///
  /// In en, this message translates to:
  /// **'Couldn\'t weigh'**
  String get careSkipReasonCouldNotWeigh;

  /// No description provided for @careSkipReasonPetUnsettled.
  ///
  /// In en, this message translates to:
  /// **'Pet too unsettled'**
  String get careSkipReasonPetUnsettled;

  /// No description provided for @careSkipReasonVetWillWeigh.
  ///
  /// In en, this message translates to:
  /// **'Vet will weigh'**
  String get careSkipReasonVetWillWeigh;

  /// No description provided for @careSkipReasonOther.
  ///
  /// In en, this message translates to:
  /// **'Other'**
  String get careSkipReasonOther;

  /// No description provided for @careSkippedWithReason.
  ///
  /// In en, this message translates to:
  /// **'Skipped · {reason}'**
  String careSkippedWithReason(String reason);

  /// No description provided for @careCompletedOnLabel.
  ///
  /// In en, this message translates to:
  /// **'When was this done?'**
  String get careCompletedOnLabel;

  /// No description provided for @careDateSaved.
  ///
  /// In en, this message translates to:
  /// **'Date saved'**
  String get careDateSaved;

  /// No description provided for @careSkipped.
  ///
  /// In en, this message translates to:
  /// **'{name} skipped'**
  String careSkipped(String name);

  /// No description provided for @careRecorded.
  ///
  /// In en, this message translates to:
  /// **'{name} recorded as done'**
  String careRecorded(String name);

  /// No description provided for @careOccurrenceLoadError.
  ///
  /// In en, this message translates to:
  /// **'Couldn\'t load this date.'**
  String get careOccurrenceLoadError;

  /// No description provided for @careNewDateTitle.
  ///
  /// In en, this message translates to:
  /// **'New date'**
  String get careNewDateTitle;

  /// No description provided for @careDateMoved.
  ///
  /// In en, this message translates to:
  /// **'Date changed'**
  String get careDateMoved;

  /// No description provided for @careEstimatedNext.
  ///
  /// In en, this message translates to:
  /// **'Estimated next: {date}'**
  String careEstimatedNext(String date);

  /// No description provided for @careIfDoneLateTitle.
  ///
  /// In en, this message translates to:
  /// **'If done after the due date'**
  String get careIfDoneLateTitle;

  /// No description provided for @careIfDoneLateKeep.
  ///
  /// In en, this message translates to:
  /// **'Keep the next date'**
  String get careIfDoneLateKeep;

  /// No description provided for @careIfDoneLateSkip.
  ///
  /// In en, this message translates to:
  /// **'Skip the next date'**
  String get careIfDoneLateSkip;

  /// No description provided for @careIfDoneLateShift.
  ///
  /// In en, this message translates to:
  /// **'Move this and following'**
  String get careIfDoneLateShift;

  /// No description provided for @careCompactPetsShownInList.
  ///
  /// In en, this message translates to:
  /// **'Pets shown in list'**
  String get careCompactPetsShownInList;

  /// No description provided for @careCompactNoPetsBody.
  ///
  /// In en, this message translates to:
  /// **'Add a pet to start planning its care.'**
  String get careCompactNoPetsBody;

  /// No description provided for @careCompactAddPet.
  ///
  /// In en, this message translates to:
  /// **'Add a pet'**
  String get careCompactAddPet;

  /// No description provided for @careCompactNoActivePlanTitle.
  ///
  /// In en, this message translates to:
  /// **'No care planned'**
  String get careCompactNoActivePlanTitle;

  /// No description provided for @careCompactNoActivePlanBody.
  ///
  /// In en, this message translates to:
  /// **'Add care to start a plan. Recorded care stays in Closed care.'**
  String get careCompactNoActivePlanBody;

  /// No description provided for @careCompactPausedOnlyTitle.
  ///
  /// In en, this message translates to:
  /// **'All care is paused'**
  String get careCompactPausedOnlyTitle;

  /// No description provided for @careCompactPausedOnlyBody.
  ///
  /// In en, this message translates to:
  /// **'Paused care is listed below. Resume an item to plan it again.'**
  String get careCompactPausedOnlyBody;

  /// No description provided for @careCompactAllClear.
  ///
  /// In en, this message translates to:
  /// **'All clear for today'**
  String get careCompactAllClear;

  /// No description provided for @careCompactAllClearUpcoming.
  ///
  /// In en, this message translates to:
  /// **'All clear for today. Upcoming care is below.'**
  String get careCompactAllClearUpcoming;

  /// No description provided for @careCompactFilteredEmpty.
  ///
  /// In en, this message translates to:
  /// **'No care matches these filters.'**
  String get careCompactFilteredEmpty;

  /// No description provided for @careCompactResetFilters.
  ///
  /// In en, this message translates to:
  /// **'Reset filters'**
  String get careCompactResetFilters;

  /// Compact Care selector summary while attention data loads.
  ///
  /// In en, this message translates to:
  /// **'Loading care status…'**
  String get careCompactSummaryLoading;

  /// Opens the selected pet profile from the compact Care selector.
  ///
  /// In en, this message translates to:
  /// **'View profile'**
  String get careCompactViewProfile;

  /// Screen reader label for the profile panel on one selected pet card.
  ///
  /// In en, this message translates to:
  /// **'View profile: {petName}'**
  String careCompactViewProfileFor(String petName);

  /// Household summary qualifier when muted pets carry attention omitted from the total.
  ///
  /// In en, this message translates to:
  /// **'{count, plural, =1{1 muted pet also needs attention} other{{count} muted pets also need attention}}'**
  String careCompactMutedAttentionQualifier(int count);

  /// No description provided for @careCompactContextualSuggestionsSection.
  ///
  /// In en, this message translates to:
  /// **'Suggested by Agatha'**
  String get careCompactContextualSuggestionsSection;

  /// No description provided for @careDockNewCare.
  ///
  /// In en, this message translates to:
  /// **'New care'**
  String get careDockNewCare;

  /// No description provided for @careDockAddCare.
  ///
  /// In en, this message translates to:
  /// **'Add care'**
  String get careDockAddCare;

  /// No description provided for @careAwayPlanFabLabel.
  ///
  /// In en, this message translates to:
  /// **'Away plan'**
  String get careAwayPlanFabLabel;

  /// No description provided for @careDockRecordWeight.
  ///
  /// In en, this message translates to:
  /// **'Record weight'**
  String get careDockRecordWeight;

  /// No description provided for @careDockExpandActions.
  ///
  /// In en, this message translates to:
  /// **'Expand care actions'**
  String get careDockExpandActions;

  /// No description provided for @careDockCollapseActions.
  ///
  /// In en, this message translates to:
  /// **'Collapse care actions'**
  String get careDockCollapseActions;

  /// No description provided for @careDockMoreActions.
  ///
  /// In en, this message translates to:
  /// **'Care actions'**
  String get careDockMoreActions;

  /// No description provided for @careDockScopeAll.
  ///
  /// In en, this message translates to:
  /// **'All care'**
  String get careDockScopeAll;

  /// No description provided for @careDockScopeFiltered.
  ///
  /// In en, this message translates to:
  /// **'All care · {petName}'**
  String careDockScopeFiltered(String petName);

  /// No description provided for @careDockSharePetReport.
  ///
  /// In en, this message translates to:
  /// **'Share pet report'**
  String get careDockSharePetReport;

  /// No description provided for @careDockPrintPetReport.
  ///
  /// In en, this message translates to:
  /// **'Print pet report'**
  String get careDockPrintPetReport;

  /// No description provided for @careDockSelectPetForReport.
  ///
  /// In en, this message translates to:
  /// **'Choose a pet for the report'**
  String get careDockSelectPetForReport;

  /// No description provided for @careDockDownloadPetReport.
  ///
  /// In en, this message translates to:
  /// **'Download pet report'**
  String get careDockDownloadPetReport;

  /// No description provided for @careDockReportHandoffFailed.
  ///
  /// In en, this message translates to:
  /// **'Could not open or share the report. Try again.'**
  String get careDockReportHandoffFailed;

  /// No description provided for @careDockOpenPetReport.
  ///
  /// In en, this message translates to:
  /// **'Open pet report'**
  String get careDockOpenPetReport;

  /// No description provided for @careDockOpenPetReportBody.
  ///
  /// In en, this message translates to:
  /// **'Your report for {petName} is ready to open.'**
  String careDockOpenPetReportBody(String petName);

  /// No description provided for @careDockReportSectionsTitle.
  ///
  /// In en, this message translates to:
  /// **'Pet report for {petName}'**
  String careDockReportSectionsTitle(String petName);

  /// No description provided for @careDraftUnsavedBody.
  ///
  /// In en, this message translates to:
  /// **'You have changes that aren\'t saved.'**
  String get careDraftUnsavedBody;

  /// No description provided for @careDiscardChanges.
  ///
  /// In en, this message translates to:
  /// **'Discard changes'**
  String get careDiscardChanges;

  /// No description provided for @careEditDetails.
  ///
  /// In en, this message translates to:
  /// **'Edit details'**
  String get careEditDetails;

  /// No description provided for @careMoreDetails.
  ///
  /// In en, this message translates to:
  /// **'More details'**
  String get careMoreDetails;

  /// No description provided for @careDetailsSaved.
  ///
  /// In en, this message translates to:
  /// **'Details saved'**
  String get careDetailsSaved;

  /// No description provided for @careEditSchedule.
  ///
  /// In en, this message translates to:
  /// **'Edit schedule'**
  String get careEditSchedule;

  /// No description provided for @careScheduleUpdated.
  ///
  /// In en, this message translates to:
  /// **'Schedule updated'**
  String get careScheduleUpdated;

  /// No description provided for @careScheduleType.
  ///
  /// In en, this message translates to:
  /// **'Schedule type'**
  String get careScheduleType;

  /// No description provided for @careEditLoadFailed.
  ///
  /// In en, this message translates to:
  /// **'Couldn\'t load the latest details. Try again.'**
  String get careEditLoadFailed;

  /// No description provided for @careEditNoAccess.
  ///
  /// In en, this message translates to:
  /// **'You can no longer change this care.'**
  String get careEditNoAccess;

  /// No description provided for @careEditClosed.
  ///
  /// In en, this message translates to:
  /// **'This care is closed, so it can\'t be changed. Nothing was saved.'**
  String get careEditClosed;

  /// No description provided for @careEditGone.
  ///
  /// In en, this message translates to:
  /// **'This care no longer exists. Nothing was saved.'**
  String get careEditGone;

  /// No description provided for @careEditConflict.
  ///
  /// In en, this message translates to:
  /// **'Someone else changed this while you were editing. Nothing was saved. Check your changes, then save again to replace theirs.'**
  String get careEditConflict;

  /// No description provided for @careEditLatestName.
  ///
  /// In en, this message translates to:
  /// **'Name is now: {value}'**
  String careEditLatestName(String value);

  /// No description provided for @careEditLatestNotes.
  ///
  /// In en, this message translates to:
  /// **'Notes are now: {value}'**
  String careEditLatestNotes(String value);

  /// No description provided for @careEditLatestNotesEmpty.
  ///
  /// In en, this message translates to:
  /// **'Notes are now empty.'**
  String get careEditLatestNotesEmpty;

  /// No description provided for @careEditReminderConflict.
  ///
  /// In en, this message translates to:
  /// **'{days, plural, =0{Someone else turned this reminder off. Nothing was saved. Choose again if you still want to change it.} =1{Someone else set this reminder to 1 day before. Nothing was saved. Choose again if you still want to change it.} other{Someone else set this reminder to {days} days before. Nothing was saved. Choose again if you still want to change it.}}'**
  String careEditReminderConflict(int days);

  /// No description provided for @careChangeDateFor.
  ///
  /// In en, this message translates to:
  /// **'Change date, {when}'**
  String careChangeDateFor(String when);

  /// No description provided for @careMoveCurrentDate.
  ///
  /// In en, this message translates to:
  /// **'Current date: {date}'**
  String careMoveCurrentDate(String date);

  /// No description provided for @careMoveChooseDate.
  ///
  /// In en, this message translates to:
  /// **'Choose a date'**
  String get careMoveChooseDate;

  /// No description provided for @careMoveThisOnly.
  ///
  /// In en, this message translates to:
  /// **'This date only'**
  String get careMoveThisOnly;

  /// No description provided for @careMoveThisAndFollowing.
  ///
  /// In en, this message translates to:
  /// **'This and following'**
  String get careMoveThisAndFollowing;

  /// No description provided for @careMoveAfterDoneHint.
  ///
  /// In en, this message translates to:
  /// **'Later dates depend on when this care is done.'**
  String get careMoveAfterDoneHint;

  /// No description provided for @careMoveNextDates.
  ///
  /// In en, this message translates to:
  /// **'Next dates'**
  String get careMoveNextDates;

  /// No description provided for @careMoveNoDates.
  ///
  /// In en, this message translates to:
  /// **'No upcoming dates'**
  String get careMoveNoDates;

  /// No description provided for @careMoveBefore.
  ///
  /// In en, this message translates to:
  /// **'Before: {dates}'**
  String careMoveBefore(String dates);

  /// No description provided for @careMoveEstimated.
  ///
  /// In en, this message translates to:
  /// **'{date} (Estimated, if done on {doneDate})'**
  String careMoveEstimated(String date, String doneDate);

  /// No description provided for @careMoveClosesNow.
  ///
  /// In en, this message translates to:
  /// **'This closes the care now. There will be no upcoming dates, and it cannot be reopened.'**
  String get careMoveClosesNow;

  /// No description provided for @careMovePreviewLoading.
  ///
  /// In en, this message translates to:
  /// **'Loading the next dates'**
  String get careMovePreviewLoading;

  /// No description provided for @careMovePreviewFailed.
  ///
  /// In en, this message translates to:
  /// **'Couldn\'t load the next dates. Nothing was saved.'**
  String get careMovePreviewFailed;

  /// No description provided for @careMoveInvalidThisDate.
  ///
  /// In en, this message translates to:
  /// **'This date can\'t move there. Choose a closer date.'**
  String get careMoveInvalidThisDate;

  /// No description provided for @careMoveInvalidDate.
  ///
  /// In en, this message translates to:
  /// **'This date can\'t move there. Choose another date.'**
  String get careMoveInvalidDate;

  /// No description provided for @careMoveDateTaken.
  ///
  /// In en, this message translates to:
  /// **'This care already has that date. Choose another date.'**
  String get careMoveDateTaken;

  /// No description provided for @careMoveChangedReview.
  ///
  /// In en, this message translates to:
  /// **'This care changed while you were editing. Nothing was saved. Check the dates, then save again.'**
  String get careMoveChangedReview;

  /// No description provided for @careMoveNoLongerOpen.
  ///
  /// In en, this message translates to:
  /// **'This date was already updated, so it wasn\'t moved.'**
  String get careMoveNoLongerOpen;

  /// No description provided for @careMoveUndone.
  ///
  /// In en, this message translates to:
  /// **'Date change undone'**
  String get careMoveUndone;

  /// No description provided for @careMoveUndoUnavailable.
  ///
  /// In en, this message translates to:
  /// **'This care has changed since, so the date change can\'t be undone.'**
  String get careMoveUndoUnavailable;

  /// No description provided for @careRepeat.
  ///
  /// In en, this message translates to:
  /// **'Repeat'**
  String get careRepeat;

  /// No description provided for @careMoreSchedule.
  ///
  /// In en, this message translates to:
  /// **'Times, end date and late care'**
  String get careMoreSchedule;

  /// No description provided for @careTimesNeedFixed.
  ///
  /// In en, this message translates to:
  /// **'Several times of day need a Fixed schedule.'**
  String get careTimesNeedFixed;

  /// No description provided for @careScheduleInvalid.
  ///
  /// In en, this message translates to:
  /// **'These settings don\'t work together. Change one of them.'**
  String get careScheduleInvalid;

  /// No description provided for @careScheduleReview.
  ///
  /// In en, this message translates to:
  /// **'Review the change'**
  String get careScheduleReview;

  /// No description provided for @careTypeToAfterDone.
  ///
  /// In en, this message translates to:
  /// **'The schedule changes to After it\'s done. Each next date is counted from the day the care is done. Open dates that have passed are marked Not recorded.'**
  String get careTypeToAfterDone;

  /// No description provided for @careTypeToFixed.
  ///
  /// In en, this message translates to:
  /// **'The schedule changes to Fixed schedule. Dates follow the calendar from the next open date, even when care is done late.'**
  String get careTypeToFixed;

  /// No description provided for @careConfirmSave.
  ///
  /// In en, this message translates to:
  /// **'Confirm and save'**
  String get careConfirmSave;

  /// No description provided for @carePausedNoDates.
  ///
  /// In en, this message translates to:
  /// **'This care is paused. Its next dates appear when it resumes.'**
  String get carePausedNoDates;

  /// No description provided for @careEditChangedReview.
  ///
  /// In en, this message translates to:
  /// **'This care changed while you were editing. Nothing was saved. Check your changes, then save again.'**
  String get careEditChangedReview;

  /// No description provided for @careManageDocuments.
  ///
  /// In en, this message translates to:
  /// **'Manage documents'**
  String get careManageDocuments;

  /// No description provided for @careDeleteCare.
  ///
  /// In en, this message translates to:
  /// **'Delete care'**
  String get careDeleteCare;

  /// No description provided for @careDeleted.
  ///
  /// In en, this message translates to:
  /// **'Care deleted'**
  String get careDeleted;

  /// No description provided for @careDeleteFailed.
  ///
  /// In en, this message translates to:
  /// **'Couldn\'t delete this care. Check your connection, then try again.'**
  String get careDeleteFailed;

  /// No description provided for @careDeleteNotAllowed.
  ///
  /// In en, this message translates to:
  /// **'This care can no longer be deleted. Nothing was changed.'**
  String get careDeleteNotAllowed;

  /// No description provided for @careProviderNotInContacts.
  ///
  /// In en, this message translates to:
  /// **'Current provider (not in your contacts)'**
  String get careProviderNotInContacts;
}

class _AppLocalizationsDelegate
    extends LocalizationsDelegate<AppLocalizations> {
  const _AppLocalizationsDelegate();

  @override
  Future<AppLocalizations> load(Locale locale) {
    return SynchronousFuture<AppLocalizations>(lookupAppLocalizations(locale));
  }

  @override
  bool isSupported(Locale locale) =>
      <String>['en', 'fr'].contains(locale.languageCode);

  @override
  bool shouldReload(_AppLocalizationsDelegate old) => false;
}

AppLocalizations lookupAppLocalizations(Locale locale) {
  // Lookup logic when only language code is specified.
  switch (locale.languageCode) {
    case 'en':
      return AppLocalizationsEn();
    case 'fr':
      return AppLocalizationsFr();
  }

  throw FlutterError(
    'AppLocalizations.delegate failed to load unsupported locale "$locale". This is likely '
    'an issue with the localizations generation tool. Please file an issue '
    'on GitHub with a reproducible sample app and the gen-l10n configuration '
    'that was used.',
  );
}
