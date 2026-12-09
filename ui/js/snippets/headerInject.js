var asmUrl = SailPoint.CONTEXT_PATH + "/plugins/pluginPage.jsf?pn=ActiveSessionsManager";
jQuery(document).ready(function () {
  jQuery('ul.navbar-right li:first').before(
    '<li class="dropdown"><a href="' + asmUrl + '" tabindex="0" role="menuitem" title="Active Sessions">' +
    '<i role="presentation" class="fa fa-users fa-lg"></i></a></li>');
});
